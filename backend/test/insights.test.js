// Phase 8 — A8 teacher insights (docs/design-learning-loop.md), on a small fixed dataset.
import { start, stop, api } from "./helpers.js";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";

const PW = "password123";
const DAY = 24 * 60 * 60 * 1000;
let svc, LectureProgress;
let course, audio, video, s3;
const tokens = {};
const tokenFor = async (email) =>
  (tokens[email] ??= (await api("POST", "/user/login", { body: { email, password: PW } })).data.token);

// Bitmap with buckets from..to (inclusive) heard
const heard = (from, to) => {
  const bytes = Buffer.alloc((to >> 3) + 1);
  for (let b = from; b <= to; b++) bytes[b >> 3] |= 1 << (b & 7);
  return bytes;
};

before(async () => {
  await start();
  const { default: User } = await import("../src/models/user.model.js");
  const { default: College } = await import("../src/models/college.model.js");
  const { default: Department } = await import("../src/models/department.model.js");
  const { default: Course } = await import("../src/models/course.model.js");
  const { default: AudioLecture } = await import("../src/models/audioLecture.model.js");
  const { default: Lecture } = await import("../src/models/videoLecture.model.js");
  const { default: Quiz } = await import("../src/models/quiz.model.js");
  const { default: QuizVersion } = await import("../src/models/quizVersion.model.js");
  const { default: QuizAttempt } = await import("../src/models/quizAttempt.model.js");
  ({ default: LectureProgress } = await import("../src/models/lectureProgress.model.js"));
  const { hashPassword } = await import("../src/services/password.service.js");
  svc = await import("../src/services/insights.service.js");

  const college = await College.create({ name: "Insight College" });
  const deptA = await Department.create({ name: "CSE", college_id: college._id });
  const deptB = await Department.create({ name: "ECE", college_id: college._id });
  const base = { password: await hashPassword(PW), isVerified: true, approvalStatus: "approved", college_id: college._id };
  const t = await User.create({ ...base, role: "Teacher", fullName: "T", email: "t@i.io", department_id: deptA._id });
  await User.create({ ...base, role: "Teacher", fullName: "T2", email: "t2@i.io", department_id: deptA._id });
  const s1 = await User.create({ ...base, role: "Student", fullName: "Asha", email: "s1@i.io", department_id: deptA._id });
  const s2 = await User.create({ ...base, role: "Student", fullName: "Bilal", email: "s2@i.io", department_id: deptA._id });
  s3 = await User.create({ ...base, role: "Student", fullName: "Chitra", email: "s3@i.io", department_id: deptA._id });
  const sb = await User.create({ ...base, role: "Student", fullName: "Other", email: "sb@i.io", department_id: deptB._id });

  course = await Course.create({ course_name: "Biology", faculty_id: t._id, college_id: college._id, department_id: deptA._id });
  audio = await AudioLecture.create({
    title: "Cells",
    faculty_id: t._id,
    course_id: course._id,
    originalSize: 1,
    audio: "https://media.test/a.webm",
    duration: 100,
    slides: [
      { slideNumber: 1, slideUrl: "https://media.test/1.webp", startTime: 0 },
      { slideNumber: 2, slideUrl: "https://media.test/2.webp", startTime: 50 },
    ],
  });
  await AudioLecture.updateOne({ _id: audio._id }, { $set: { createdAt: new Date(Date.now() - 10 * DAY) } }, { timestamps: false });
  video = await Lecture.create({ title: "Video", faculty_id: t._id, course_id: course._id, course_name: "Biology", url: "https://media.test/v.mp4", originalSize: 5, compressedSize: 2, duration: 60 });
  // Waiting for slide-timing review: not published, so not counted
  await AudioLecture.create({ title: "Draft", status: "review", faculty_id: t._id, course_id: course._id, originalSize: 1, audio: "x", duration: 10, slides: [] });

  const row = (user, lecture, type, bits, extra = {}) =>
    LectureProgress.create({
      userId: user._id,
      courseId: course._id,
      lectureType: type,
      lectureId: lecture._id,
      duration: lecture.duration,
      heard: bits,
      heardSeconds: 0,
      positionAt: new Date("2026-12-10T10:00:00Z"),
      ...extra,
    });
  await row(s1, audio, "audio", heard(0, 9), { heardSeconds: 100, completedAt: new Date(), positionAt: new Date("2026-12-11T10:00:00Z") });
  await row(s1, video, "video", heard(0, 2), { heardSeconds: 30 });
  await row(s2, audio, "audio", heard(0, 4), { heardSeconds: 50 });
  await row(sb, audio, "audio", heard(0, 9), { heardSeconds: 100, completedAt: new Date() }); // another department

  const questions = [
    { id: "q1", text: "Q1", options: ["a", "b", "c", "d"], answer: 0, startTime: 0 },
    { id: "q2", text: "Q2", options: ["a", "b", "c", "d"], answer: 2, startTime: 50, slideNumber: 2 },
  ];
  const quiz = await Quiz.create({ lectureType: "audio", lectureId: audio._id, courseId: course._id, status: "published", draft: questions, published: { version: 1, questions, publishedAt: new Date() } });
  await QuizVersion.create({ quizId: quiz._id, version: 1, questions });
  const attempt = (user, id, answers, score, first, finishedAt) =>
    QuizAttempt.create({ attemptId: id, userId: user._id, quizId: quiz._id, courseId: course._id, lectureType: "audio", lectureId: audio._id, version: 1, answers, correct: [], score, total: 2, first, finishedAt });
  await attempt(s1, "attempt-s1-a", [0, 2], 2, true, new Date("2026-12-11T11:00:00Z"));
  await attempt(s1, "attempt-s1-b", [0, 0], 1, false, new Date("2026-12-11T12:00:00Z"));
  await attempt(s2, "attempt-s2-a", [1, 1], 0, true, new Date("2026-12-11T09:00:00Z"));
});

after(stop);

describe("A8 — course insights", () => {
  test("overview, lectures and students on a fixed dataset", async () => {
    const r = await api("GET", `/teacher/courses/${course._id}/insights`, { token: await tokenFor("t@i.io") });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.overview, { students: 3, lectures: 2, avgCompletion: 17 }); // 1 of 3 × 2

    const [cells, vid] = r.data.lectures;
    assert.equal(cells.title, "Cells", "oldest first; the lecture under review isn't counted");
    assert.deepEqual(
      { started: cells.started, completed: cells.completed, quizTakers: cells.quizTakers, avgScore: cells.avgScore },
      { started: 67, completed: 33, quizTakers: 2, avgScore: 50 },
      "the other department's student is not counted; only first attempts"
    );
    assert.deepEqual({ started: vid.started, completed: vid.completed, avgScore: vid.avgScore }, { started: 33, completed: 0, avgScore: null });

    const byName = Object.fromEntries(r.data.students.map((s) => [s.name, s]));
    assert.deepEqual(Object.keys(byName), ["Asha", "Bilal", "Chitra"]);
    assert.equal(byName.Asha.completed, 1);
    assert.equal(byName.Asha.avgScore, 100);
    assert.deepEqual(byName.Asha.attention, []);
    assert.equal(new Date(byName.Asha.lastActive).toISOString(), "2026-12-11T12:00:00.000Z", "a retake counts as activity");
    assert.deepEqual(byName.Bilal.attention, ["behind", "lowScore"]);
    assert.deepEqual(byName.Chitra.attention, ["behind"]);
    assert.equal(byName.Chitra.lastActive, null);
    assert.ok(JSON.stringify(r.data).length < 30 * 1024);
  });

  test("only the course's teacher can open it", async () => {
    assert.equal((await api("GET", `/teacher/courses/${course._id}/insights`, { token: await tokenFor("t2@i.io") })).status, 403);
    assert.equal((await api("GET", `/teacher/courses/${course._id}/insights`, { token: await tokenFor("s1@i.io") })).status, 403);
    assert.equal((await api("GET", `/teacher/courses/${audio._id}/insights`, { token: await tokenFor("t@i.io") })).status, 404);
  });

  test("results are cached for a few minutes", async () => {
    await LectureProgress.create({ userId: s3._id, courseId: course._id, lectureType: "video", lectureId: video._id, duration: 60, heard: heard(0, 5), heardSeconds: 60, completedAt: new Date() });
    const token = await tokenFor("t@i.io");
    const cachedRes = await api("GET", `/teacher/courses/${course._id}/insights`, { token });
    assert.equal(cachedRes.data.lectures[1].completed, 0, "still the cached numbers");
    svc.clearInsightsCache();
    const fresh = await api("GET", `/teacher/courses/${course._id}/insights`, { token });
    assert.equal(fresh.data.lectures[1].completed, 33);
  });
});

describe("A8 — lecture insights", () => {
  test("where students stop, and the hardest questions", async () => {
    svc.clearInsightsCache();
    const r = await api("GET", `/teacher/lectures/audio/${audio._id}/insights`, { token: await tokenFor("t@i.io") });
    assert.equal(r.status, 200);
    assert.equal(r.data.students, 3);
    assert.equal(r.data.started, 2);
    assert.equal(r.data.completed, 1);
    assert.deepEqual(r.data.lecture.slides, [{ slideNumber: 1, startTime: 0 }, { slideNumber: 2, startTime: 50 }]);
    // Both students heard the first 50 s; one stayed to the end
    assert.deepEqual(r.data.curve.map((p) => p.p), [100, 100, 100, 100, 100, 50, 50, 50, 50, 50]);
    assert.deepEqual(r.data.curve.map((p) => p.t).slice(0, 3), [0, 10, 20]);

    const { quiz } = r.data;
    assert.equal(quiz.version, 1);
    assert.equal(quiz.attempts, 2, "each student's first try at this version");
    assert.equal(quiz.avgScore, 50);
    assert.deepEqual(quiz.questions.map((q) => [q.correct, q.topWrong]), [
      [50, { option: 1, count: 1 }],
      [50, { option: 1, count: 1 }],
    ]);
    assert.equal(quiz.questions[1].slideNumber, 2);
  });

  test("only the course's teacher can open it", async () => {
    assert.equal((await api("GET", `/teacher/lectures/audio/${audio._id}/insights`, { token: await tokenFor("t2@i.io") })).status, 403);
    assert.equal((await api("GET", `/teacher/lectures/audio/${course._id}/insights`, { token: await tokenFor("t@i.io") })).status, 404);
    assert.equal((await api("GET", `/teacher/lectures/nope/${audio._id}/insights`, { token: await tokenFor("t@i.io") })).status, 404);
  });

  test("long lectures are downsampled to at most 120 points", () => {
    const bits = heard(0, 999);
    const points = svc.listeningCurve([bits], 10_000, 1);
    assert.ok(points.length <= svc.MAX_POINTS);
    assert.ok(points.every((p) => p.p === 100));
    assert.deepEqual(svc.listeningCurve([], 100, 0), []);
  });
});
