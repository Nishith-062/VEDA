// Phase 4 — A4 automatic slide timing (review → publish) and A2 AI notes.
import { start, stop, api, baseUrl } from "./helpers.js";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Writable } from "node:stream";
import ffmpegStatic from "ffmpeg-static";
import sharp from "sharp";

const run = promisify(execFile);
const PW = "password123";
const WORKER = { "x-worker-token": "test-worker-token" };

let AudioLecture, Lecture, AiJob, LectureNotes, Transcript;
let teacher, course, tmp;

const tokenFor = async (email) => (await api("POST", "/user/login", { body: { email, password: PW } })).data.token;

const claim = async (types) => {
  const res = await fetch(`${baseUrl}/worker/jobs/claim`, {
    method: "POST",
    headers: { "content-type": "application/json", ...WORKER },
    body: JSON.stringify({ workerId: "w", types }),
  });
  return { status: res.status, data: res.status === 200 ? await res.json() : null };
};
const complete = async (jobId, result) => {
  const form = new FormData();
  form.append("workerId", "w");
  form.append("result", new Blob([JSON.stringify(result)]), "result.json");
  const res = await fetch(`${baseUrl}/worker/jobs/${jobId}/complete`, { method: "POST", headers: WORKER, body: form });
  return { status: res.status, data: await res.json() };
};
const upload = async (fields, slides = 3) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append("course_id", String(course._id));
  form.append("audio", new Blob([fs.readFileSync(path.join(tmp, "talk.mp3"))]), "talk.mp3");
  for (let i = 0; i < slides; i++) form.append("slides", new Blob([fs.readFileSync(path.join(tmp, "slide.png"))]), `s${i}.png`);
  const res = await fetch(`${baseUrl}/lectures/upload`, {
    method: "POST",
    headers: { authorization: `Bearer ${await tokenFor("t@n.io")}` },
    body: form,
  });
  return { status: res.status, data: await res.json() };
};

const SEGMENTS = [
  { start: 0, end: 5, text: "Welcome. Today: cell structure." },
  { start: 5, end: 40, text: "The nucleus holds DNA." },
  { start: 40, end: 80, text: "Mitochondria make energy." },
];

before(async () => {
  await start();
  const { default: User } = await import("../src/models/user.model.js");
  const { default: College } = await import("../src/models/college.model.js");
  const { default: Department } = await import("../src/models/department.model.js");
  const { default: Course } = await import("../src/models/course.model.js");
  ({ default: AudioLecture } = await import("../src/models/audioLecture.model.js"));
  ({ default: Lecture } = await import("../src/models/videoLecture.model.js"));
  ({ default: AiJob } = await import("../src/models/aiJob.model.js"));
  ({ default: LectureNotes } = await import("../src/models/lectureNotes.model.js"));
  ({ default: Transcript } = await import("../src/models/transcript.model.js"));
  const { hashPassword } = await import("../src/services/password.service.js");

  const { default: cloudinary } = await import("../src/config/cloudinary.js");
  let n = 0;
  cloudinary.uploader.upload = async (p) => ({ secure_url: `https://media.test/${++n}${path.extname(p)}`, bytes: 1000 });
  cloudinary.uploader.upload_stream = (o, cb) =>
    new Writable({ write(c, e, next) { next(); }, final(next) { cb(null, { secure_url: `https://media.test/s${++n}.webp` }); next(); } });

  const college = await College.create({ name: "Notes College" });
  const dept = await Department.create({ name: "BIO", college_id: college._id });
  const base = { password: await hashPassword(PW), isVerified: true, approvalStatus: "approved", college_id: college._id, department_id: dept._id };
  teacher = await User.create({ ...base, role: "Teacher", fullName: "T", email: "t@n.io" });
  await User.create({ ...base, role: "Teacher", fullName: "O", email: "other@n.io" });
  await User.create({ ...base, role: "Student", fullName: "S", email: "s@n.io" });
  course = await Course.create({ course_name: "Cells", faculty_id: teacher._id, college_id: college._id, department_id: dept._id });

  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "veda-p4-"));
  await run(ffmpegStatic, ["-y", "-f", "lavfi", "-i", "sine=frequency=300:duration=3", path.join(tmp, "talk.mp3")]);
  await sharp({ create: { width: 32, height: 18, channels: 3, background: "#225588" } }).png().toFile(path.join(tmp, "slide.png"));
});

after(async () => {
  fs.rmSync(tmp, { recursive: true, force: true });
  await stop();
});

let autoId;

describe("A4 — upload with automatic slide timing", () => {
  test("manual mode still requires timestamps", async () => {
    assert.equal((await upload({ title: "No times" })).status, 400);
  });

  test("auto mode needs no timestamps; lecture waits in 'processing' with even provisional timings", async () => {
    const r = await upload({ title: "Cells", autoTiming: "true", language: "en" });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    autoId = r.data.data._id;
    const lecture = await AudioLecture.findById(autoId);
    assert.equal(lecture.status, "processing");
    assert.deepEqual(lecture.slides.map((s) => s.startTime), [0, 30, 60]);
  });

  test("students can't see it yet", async () => {
    const token = await tokenFor("s@n.io");
    const list = await api("GET", `/students/audiocourses/${course._id}/lectures`, { token });
    assert.equal(list.status, 404, "no published lectures in the course yet");
    assert.equal((await api("GET", `/lectures/audio/${autoId}`, { token })).status, 404);
  });

  test("after transcription the next job is slide alignment, not notes", async () => {
    const c = await claim(["transcribe"]);
    assert.equal(String(c.data.job.lectureId), String(autoId));
    assert.equal((await complete(c.data.job.id, { language: "en", segments: SEGMENTS })).status, 200);
    const types = (await AiJob.find({ lectureId: autoId, status: "queued" })).map((j) => j.type);
    assert.deepEqual(types, ["align_slides"]);
  });

  test("the worker gets slides + transcript; its suggestions move the lecture to 'review'", async () => {
    const c = await claim(["align_slides"]);
    assert.equal(c.data.inputs.slides.length, 3);
    assert.equal(c.data.inputs.segments.length, 3);
    assert.match(c.data.inputs.slides[0].slideUrl, /^https:\/\/media\.test\//);

    const r = await complete(c.data.job.id, {
      slides: [
        { slideNumber: 1, startTime: 0, confidence: 0.9 },
        { slideNumber: 2, startTime: 5, confidence: 0.8 },
        { slideNumber: 3, startTime: 40, confidence: 0.2 },
      ],
    });
    assert.equal(r.status, 200);
    const lecture = await AudioLecture.findById(autoId);
    assert.equal(lecture.status, "review");
    assert.deepEqual(lecture.slides.map((s) => s.startTime), [0, 5, 40]);
    assert.equal(lecture.slides[2].confidence, 0.2);
  });

  test("review screen data is for the lecture's teacher only", async () => {
    const own = await api("GET", `/lectures/audio/${autoId}/review`, { token: await tokenFor("t@n.io") });
    assert.equal(own.status, 200);
    assert.equal(own.data.lecture.status, "review");
    assert.equal(own.data.lecture.slides[1].suggestedStartTime, 5);
    assert.equal((await api("GET", `/lectures/audio/${autoId}/review`, { token: await tokenFor("other@n.io") })).status, 404);
    assert.equal((await api("GET", `/lectures/audio/${autoId}/review`, { token: await tokenFor("s@n.io") })).status, 403);
  });

  test("saving timings validates count and order", async () => {
    const token = await tokenFor("t@n.io");
    const save = (startTimes) => api("PUT", `/lectures/audio/${autoId}/timings`, { token, body: { startTimes } });
    assert.equal((await save([0, 5])).status, 400, "one per slide");
    assert.equal((await save([0, 50, 40])).status, 400, "must not go backwards");
    assert.equal((await save([0, 5, 45])).status, 200);
    assert.deepEqual((await AudioLecture.findById(autoId)).slides.map((s) => s.startTime), [0, 5, 45]);
  });

  test("publishing makes it visible to students and queues notes", async () => {
    assert.equal((await api("POST", `/lectures/audio/${autoId}/publish`, { token: await tokenFor("t@n.io") })).status, 200);
    assert.equal((await AudioLecture.findById(autoId)).status, "published");
    assert.ok(await AiJob.exists({ lectureId: autoId, type: "generate_notes", status: "queued" }));

    const list = await api("GET", `/students/audiocourses/${course._id}/lectures`, { token: await tokenFor("s@n.io") });
    assert.equal(list.data.lectures.length, 1);
    assert.equal(list.data.lectures[0].notes.status, "processing");
  });

  test("a late suggestion never overrides timings the teacher published", async () => {
    const job = await AiJob.create({ type: "align_slides", lectureType: "audio", lectureId: autoId });
    await AiJob.updateMany({ type: "generate_notes" }, { $set: { createdAt: new Date(Date.now() + 60_000) } }); // keep notes for later
    const c = await claim(["align_slides"]);
    assert.equal(String(c.data.job.id), String(job._id));
    await complete(job._id, { slides: [{ slideNumber: 2, startTime: 99, confidence: 0.5 }] });
    const lecture = await AudioLecture.findById(autoId);
    assert.equal(lecture.status, "published");
    assert.equal(lecture.slides[1].startTime, 5);
    assert.equal(lecture.slides[1].suggestedStartTime, 99);
  });
});

describe("A2 — notes", () => {
  const NOTES = {
    language: "en",
    model: "test-llm",
    summary: "Cells have a nucleus and mitochondria.",
    keyPoints: ["Nucleus stores DNA", "Mitochondria make energy"],
    sections: [
      { slideNumber: 1, startTime: 0, points: ["Intro to cells"] },
      { slideNumber: 2, startTime: 5, points: ["Nucleus holds DNA"] },
      { slideNumber: 3, startTime: 45, points: ["Mitochondria = energy"] },
    ],
  };

  test("the worker gets transcript, final slide timings and title", async () => {
    const c = await claim(["generate_notes"]);
    assert.equal(String(c.data.job.lectureId), String(autoId));
    assert.equal(c.data.inputs.title, "Cells");
    assert.deepEqual(c.data.inputs.slides.map((s) => s.startTime), [0, 5, 45]);
    assert.equal(c.data.inputs.segments.length, 3);

    const bad = await complete(c.data.job.id, { keyPoints: ["no summary"] });
    assert.equal(bad.status, 400, "summary is required");
    assert.equal((await AiJob.findById(c.data.job.id)).status, "failed");
  });

  test("valid notes are stored and served to students with versioned caching", async () => {
    const job = await AiJob.create({ type: "generate_notes", lectureType: "audio", lectureId: autoId });
    const c = await claim(["generate_notes"]);
    assert.equal(String(c.data.job.id), String(job._id));
    assert.equal((await complete(job._id, NOTES)).status, 200);

    const token = await tokenFor("s@n.io");
    const r = await api("GET", `/lectures/audio/${autoId}/notes?v=1`, { token });
    assert.equal(r.status, 200);
    assert.equal(r.data.summary, NOTES.summary);
    assert.equal(r.data.sections[2].points[0], "Mitochondria = energy");
    assert.match(r.headers.get("cache-control"), /immutable/);

    const lecture = await api("GET", `/lectures/audio/${autoId}`, { token });
    assert.deepEqual(lecture.data.data.notes, { status: "ready", version: 1 });
  });

  test("teacher edits are kept even if notes are generated again", async () => {
    const token = await tokenFor("t@n.io");
    assert.equal((await api("PUT", `/lectures/audio/${autoId}/notes`, { token: await tokenFor("other@n.io"), body: { summary: "x" } })).status, 404);
    const r = await api("PUT", `/lectures/audio/${autoId}/notes`, { token, body: { summary: "Teacher's own summary.", keyPoints: ["A", "", "B"] } });
    assert.equal(r.status, 200);
    assert.equal(r.data.version, 2);
    assert.deepEqual(r.data.keyPoints, ["A", "B"]);

    const job = await AiJob.create({ type: "generate_notes", lectureType: "audio", lectureId: autoId });
    await claim(["generate_notes"]);
    await complete(job._id, { ...NOTES, summary: "AI rewrite" });
    assert.equal((await LectureNotes.findOne({ lectureId: autoId })).summary, "Teacher's own summary.");
  });

  test("hidden notes disappear for students but not for the teacher", async () => {
    const teacherToken = await tokenFor("t@n.io");
    const studentToken = await tokenFor("s@n.io");
    await api("POST", `/lectures/audio/${autoId}/notes/visibility`, { token: teacherToken, body: { hidden: true } });
    assert.equal((await api("GET", `/lectures/audio/${autoId}/notes`, { token: studentToken })).status, 404);
    assert.equal((await api("GET", `/lectures/audio/${autoId}/notes`, { token: teacherToken })).status, 200);
    await api("POST", `/lectures/audio/${autoId}/notes/visibility`, { token: teacherToken, body: { hidden: false } });
    assert.equal((await api("GET", `/lectures/audio/${autoId}/notes`, { token: studentToken })).status, 200);
  });
});

describe("job chaining for other lectures", () => {
  test("manual-timing lectures go straight from transcript to notes", async () => {
    const r = await upload({ title: "Manual", timestamps: "[0, 10, 20]" });
    const id = r.data.data._id;
    assert.equal((await AudioLecture.findById(id)).status, "published");
    const c = await claim(["transcribe"]);
    await complete(c.data.job.id, { segments: SEGMENTS });
    assert.deepEqual((await AiJob.find({ lectureId: id, status: "queued" })).map((j) => j.type), ["generate_notes"]);
  });

  test("video lectures get notes after their transcript", async () => {
    const video = await Lecture.create({
      title: "Video", faculty_id: teacher._id, course_id: course._id, url: "https://media.test/v.mp4", originalSize: 1, compressedSize: 1,
    });
    const job = await AiJob.create({ type: "transcribe", lectureType: "video", lectureId: video._id, createdAt: new Date(0) });
    const c = await claim(["transcribe"]);
    assert.equal(String(c.data.job.id), String(job._id));
    await complete(job._id, { segments: SEGMENTS });
    assert.ok(await AiJob.exists({ lectureId: video._id, type: "generate_notes", status: "queued" }));
  });

  test("Retry on a lecture with a transcript but no notes queues notes", async () => {
    const old = await AudioLecture.create({
      title: "Old", faculty_id: teacher._id, course_id: course._id, originalSize: 1, audio: "https://media.test/o.mp3",
    });
    await Transcript.create({ lectureType: "audio", lectureId: old._id, segments: SEGMENTS });
    await api("POST", `/lectures/audio/${old._id}/ai/retry`, { token: await tokenFor("t@n.io") });
    assert.ok(await AiJob.exists({ lectureId: old._id, type: "generate_notes", status: "queued" }));
  });
});
