// Phase 5 — S1 course access checks and C6 progress tracking (docs/design-learning-loop.md).
import { start, stop, api } from "./helpers.js";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";

const PW = "password123";
let svc, LectureProgress, User;
let courseA, courseB, audioA, reviewA, videoA, audioB;

const tokens = {};
const tokenFor = async (email) =>
  (tokens[email] ??= (await api("POST", "/user/login", { body: { email, password: PW } })).data.token);

// base64 bitmap with the given 10-second buckets heard
const heard = (...buckets) => {
  const bytes = Buffer.alloc(Math.max(0, ...buckets.map((b) => (b >> 3) + 1)));
  for (const b of buckets) bytes[b >> 3] |= 1 << (b & 7);
  return bytes.toString("base64");
};
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const sync = async (email, progress) => api("POST", "/students/sync", { token: await tokenFor(email), body: { progress } });
const item = (lecture, type, extra = {}) => ({ lectureType: type, lectureId: String(lecture._id), duration: 100, ...extra });

before(async () => {
  await start();
  ({ default: User } = await import("../src/models/user.model.js"));
  const { default: College } = await import("../src/models/college.model.js");
  const { default: Department } = await import("../src/models/department.model.js");
  const { default: Course } = await import("../src/models/course.model.js");
  const { default: AudioLecture } = await import("../src/models/audioLecture.model.js");
  const { default: Lecture } = await import("../src/models/videoLecture.model.js");
  const { default: Transcript } = await import("../src/models/transcript.model.js");
  const { default: LectureNotes } = await import("../src/models/lectureNotes.model.js");
  ({ default: LectureProgress } = await import("../src/models/lectureProgress.model.js"));
  const { hashPassword } = await import("../src/services/password.service.js");
  svc = await import("../src/services/progress.service.js");

  const college = await College.create({ name: "Progress College" });
  const other = await College.create({ name: "Other College" });
  const deptA = await Department.create({ name: "CSE", college_id: college._id });
  const deptB = await Department.create({ name: "ECE", college_id: college._id });
  const base = { password: await hashPassword(PW), isVerified: true, approvalStatus: "approved", college_id: college._id };

  const tA = await User.create({ ...base, role: "Teacher", fullName: "TA", email: "ta@p.io", department_id: deptA._id });
  const tB = await User.create({ ...base, role: "Teacher", fullName: "TB", email: "tb@p.io", department_id: deptB._id });
  await User.create({ ...base, role: "Student", fullName: "SA", email: "sa@p.io", department_id: deptA._id });
  await User.create({ ...base, role: "Student", fullName: "SA2", email: "sa2@p.io", department_id: deptA._id });
  await User.create({ ...base, role: "Student", fullName: "SB", email: "sb@p.io", department_id: deptB._id });
  await User.create({ ...base, role: "Admin", fullName: "AD", email: "ad@p.io" });
  await User.create({ ...base, role: "Admin", fullName: "AX", email: "ax@p.io", college_id: other._id });

  courseA = await Course.create({ course_name: "Algorithms", faculty_id: tA._id, college_id: college._id, department_id: deptA._id });
  courseB = await Course.create({ course_name: "Circuits", faculty_id: tB._id, college_id: college._id, department_id: deptB._id });

  const audio = (course, teacher, extra = {}) =>
    AudioLecture.create({
      title: "Sorting",
      faculty_id: teacher._id,
      course_id: course._id,
      originalSize: 1,
      audio: "https://media.test/a.webm",
      duration: 100,
      slides: [{ slideNumber: 1, slideUrl: "https://media.test/1.webp", startTime: 0 }],
      ...extra,
    });
  audioA = await audio(courseA, tA);
  reviewA = await audio(courseA, tA, { title: "Draft", status: "review" });
  audioB = await audio(courseB, tB);
  videoA = await Lecture.create({
    title: "Graphs",
    faculty_id: tA._id,
    course_id: courseA._id,
    course_name: "Algorithms",
    url: "https://media.test/v.mp4",
    originalSize: 5,
    compressedSize: 2,
    duration: 60,
  });

  await Transcript.create({ lectureType: "audio", lectureId: audioA._id, segments: [{ start: 0, end: 5, text: "Hi" }] });
  await LectureNotes.create({ lectureType: "audio", lectureId: audioA._id, summary: "Sorting basics." });
});

after(stop);

describe("S1 — course access checks", () => {
  test("students list lectures only for courses in their department", async () => {
    const own = await api("GET", `/students/audiocourses/${courseA._id}/lectures`, { token: await tokenFor("sa@p.io") });
    assert.equal(own.status, 200);
    assert.deepEqual(own.data.lectures.map((l) => l.title), ["Sorting"], "lectures in review stay hidden");

    for (const path of [`/students/audiocourses/${courseA._id}/lectures`, `/students/courses/${courseA._id}/lectures`]) {
      assert.equal((await api("GET", path, { token: await tokenFor("sb@p.io") })).status, 403, path);
    }
    assert.equal((await api("GET", "/students/courses/nope/lectures", { token: await tokenFor("sa@p.io") })).status, 404);
  });

  test("one lecture needs a login and access to its course", async () => {
    const path = `/lectures/audio/${audioA._id}`;
    assert.equal((await api("GET", path)).status, 401);
    assert.equal((await api("GET", path, { token: await tokenFor("sb@p.io") })).status, 403);
    const ok = await api("GET", path, { token: await tokenFor("sa@p.io") });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.data.progress, null);
    assert.equal((await api("GET", `/lectures/audio/${reviewA._id}`, { token: await tokenFor("sa@p.io") })).status, 404);
  });

  test("transcripts and notes follow the same rule for every role", async () => {
    const cases = [
      ["sa@p.io", 200],
      ["sb@p.io", 403],
      ["ta@p.io", 200],
      ["tb@p.io", 403],
      ["ad@p.io", 200],
      ["ax@p.io", 403],
    ];
    for (const [email, status] of cases) {
      const token = await tokenFor(email);
      assert.equal((await api("GET", `/lectures/audio/${audioA._id}/transcript`, { token })).status, status, `transcript ${email}`);
      assert.equal((await api("GET", `/lectures/audio/${audioA._id}/notes`, { token })).status, status, `notes ${email}`);
    }
  });

  test("the open lecture lists are gone", async () => {
    assert.equal((await api("GET", "/lectures")).status, 404);
    assert.equal((await api("GET", "/lectures/audio")).status, 404);
  });

  test("a video lecture can be fetched by id (V1)", async () => {
    const r = await api("GET", `/lectures/video/${videoA._id}`, { token: await tokenFor("sa@p.io") });
    assert.equal(r.status, 200);
    assert.equal(r.data.data.title, "Graphs");
    assert.deepEqual(r.data.data.transcript, { status: "none" });
    assert.equal(r.data.data.progress, null);
    assert.equal((await api("GET", `/lectures/video/${videoA._id}`, { token: await tokenFor("sb@p.io") })).status, 403);
  });
});

describe("C6 — merge rules", () => {
  const parse = (raw) => svc.parseItem({ lectureType: "audio", lectureId: String(audioA._id), ...raw });
  const now = new Date("2026-12-12T10:00:00Z");

  test("heard bitmaps merge the same in any order, and repeating changes nothing", () => {
    const a = parse({ heard: heard(0, 1, 2) });
    const b = parse({ heard: heard(2, 3, 20) });
    const ab = svc.mergeProgress(svc.mergeProgress(null, a, { now }), b, { now });
    const ba = svc.mergeProgress(svc.mergeProgress(null, b, { now }), a, { now });
    assert.deepEqual(ab.heard, ba.heard);
    assert.deepEqual(svc.mergeProgress(ab, b, { now }).heard, ab.heard);
    assert.equal(ab.heardSeconds, 50);
  });

  test("the resume position with the later client time wins; future times are clamped", () => {
    const early = parse({ lastPosition: 30, positionAt: "2026-12-12T09:00:00Z" });
    const late = parse({ lastPosition: 70, positionAt: "2026-12-12T09:30:00Z" });
    assert.equal(svc.mergeProgress(svc.mergeProgress(null, late, { now }), early, { now }).lastPosition, 70);
    const future = svc.mergeProgress(null, parse({ lastPosition: 10, positionAt: "2030-01-01T00:00:00Z" }), { now });
    assert.deepEqual(future.positionAt, now);
  });

  test("90% heard completes a lecture, and completion is never undone", () => {
    const done = svc.mergeProgress(null, parse({ heard: heard(...range(0, 8)) }), { lectureDuration: 100, now });
    assert.deepEqual(done.completedAt, now);
    assert.equal(done.completedVia, "listen");
    const later = svc.mergeProgress(done, parse({ heard: "" }), { lectureDuration: 100, now: new Date() });
    assert.deepEqual(later.completedAt, now);

    const partial = svc.mergeProgress(null, parse({ heard: heard(...range(0, 7)) }), { lectureDuration: 100, now });
    assert.equal(partial.completedAt, null, "80% is not complete");
  });

  test("malformed bitmaps are rejected", () => {
    assert.equal(svc.decodeHeard("not base64!"), null);
    assert.equal(svc.decodeHeard("A".repeat(1000)), null);
    assert.equal(svc.parseItem({ lectureType: "pdf", lectureId: String(audioA._id) }), null);
  });
});

describe("C6 — sync endpoint", () => {
  test("listening offline shows up after one sync, in lists and in the lecture", async () => {
    const r = await sync("sa@p.io", [item(audioA, "audio", { heard: heard(...range(0, 4)), lastPosition: 48, positionAt: Date.now() })]);
    assert.equal(r.status, 200);
    assert.equal(r.data.progress[0].heardPercent, 50);
    assert.equal(r.data.progress[0].completedAt, null);

    const list = await api("GET", `/students/audiocourses/${courseA._id}/lectures`, { token: await tokenFor("sa@p.io") });
    assert.deepEqual(list.data.lectures[0].progress, { p: 50, pos: 48, done: false });
    const one = await api("GET", `/lectures/audio/${audioA._id}`, { token: await tokenFor("sa@p.io") });
    assert.deepEqual(one.data.data.progress, { p: 50, pos: 48, done: false });
  });

  test("sending the same sync twice changes nothing", async () => {
    const body = [item(audioA, "audio", { heard: heard(...range(0, 4)) })];
    const first = await sync("sa@p.io", body);
    const second = await sync("sa@p.io", body);
    assert.deepEqual(second.data.progress, first.data.progress);
  });

  test("two devices that heard different halves merge to completed", async () => {
    const r = await sync("sa@p.io", [item(audioA, "audio", { heard: heard(...range(5, 9)) })]);
    assert.equal(r.data.progress[0].heardPercent, 100);
    assert.equal(r.data.progress[0].completedVia, "listen");

    const courses = await api("GET", "/students/courses", { token: await tokenFor("sa@p.io") });
    const algo = courses.data.courses.find((c) => c.course_name === "Algorithms");
    assert.deepEqual(algo.progress, { done: 1, total: 2 }, "the lecture in review doesn't count");
  });

  test("skipping to the end does not complete a lecture", async () => {
    const r = await sync("sa@p.io", [item(videoA, "video", { heard: heard(5), duration: 60 })]);
    assert.equal(r.data.progress[0].completedAt, null);
    assert.equal(r.data.progress[0].heardPercent, 17);
  });

  test("the lecture's own duration beats a duration sent by the client", async () => {
    const r = await sync("sa2@p.io", [item(audioA, "audio", { heard: heard(0), duration: 10 })]);
    assert.equal(r.data.progress[0].duration, 100);
    assert.equal(r.data.progress[0].completedAt, null);
  });

  test("reaching the end of the text completes a lecture (L2)", async () => {
    const r = await sync("sa2@p.io", [item(videoA, "video", { completed: "text" })]);
    assert.equal(r.data.progress[0].completedVia, "text");
  });

  test("two devices syncing at the same moment both count", async () => {
    await Promise.all([
      sync("sa2@p.io", [item(audioA, "audio", { heard: heard(1, 2) })]),
      sync("sa2@p.io", [item(audioA, "audio", { heard: heard(3, 4) })]),
    ]);
    const stored = await LectureProgress.findOne({ lectureId: audioA._id, userId: (await User.findOne({ email: "sa2@p.io" }))._id });
    assert.equal(stored.heardSeconds, 50, "buckets 0–4");
  });

  test("items the student can't access, unpublished or malformed are rejected and not stored", async () => {
    const r = await sync("sb@p.io", [
      item(audioA, "audio", { heard: heard(0) }),
      item(reviewA, "audio", { heard: heard(0) }),
      { lectureType: "audio", lectureId: "x" },
      item(audioB, "audio", { heard: heard(0) }),
    ]);
    assert.equal(r.status, 200);
    assert.equal(r.data.rejected.length, 3);
    assert.equal(r.data.progress.length, 1);
    assert.equal(r.data.progress[0].lectureId, String(audioB._id));
    const sb = await User.findOne({ email: "sb@p.io" });
    assert.equal(await LectureProgress.countDocuments({ userId: sb._id }), 1);
  });

  test("too many items, or a non-student, is refused", async () => {
    const many = Array.from({ length: 51 }, () => item(audioA, "audio"));
    assert.equal((await sync("sa@p.io", many)).status, 400);
    assert.equal((await api("POST", "/students/sync", { token: await tokenFor("ta@p.io"), body: { progress: [] } })).status, 403);
  });

  test("deleting a student deletes their progress", async () => {
    const sa2 = await User.findOne({ email: "sa2@p.io" });
    assert.ok(await LectureProgress.countDocuments({ userId: sa2._id }));
    const r = await api("DELETE", `/admin/students/${sa2._id}`, { token: await tokenFor("ad@p.io") });
    assert.equal(r.status, 200);
    assert.equal(await LectureProgress.countDocuments({ userId: sa2._id }), 0);
  });
});
