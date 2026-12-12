// Phase 3 — AI job queue, worker API, transcripts (A1) and the backfill script.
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

let User, College, Department, Course, AudioLecture, AiJob, Transcript, hashPassword;
let teacher, course, tmp;
const uploads = []; // what the Cloudinary stand-in received

const tokenFor = async (email) =>
  (await api("POST", "/user/login", { body: { email, password: PW } })).data.token;

const worker = async (method, p, body, { token = WORKER } = {}) => {
  const res = await fetch(baseUrl + "/worker" + p, {
    method,
    headers: { "content-type": "application/json", ...token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
};

const claim = (workerId, types = ["transcribe", "transcode_audio"]) => worker("POST", "/jobs/claim", { workerId, types });

// Completes a job the way the worker program does: multipart with result.json (+ optional file)
const complete = async (jobId, workerId, result, filePath) => {
  const form = new FormData();
  form.append("workerId", workerId);
  form.append("result", new Blob([JSON.stringify(result)], { type: "application/json" }), "result.json");
  if (filePath) form.append("file", new Blob([fs.readFileSync(filePath)]), path.basename(filePath));
  const res = await fetch(`${baseUrl}/worker/jobs/${jobId}/complete`, { method: "POST", headers: WORKER, body: form });
  return { status: res.status, data: await res.json() };
};

const SEGMENTS = [
  { start: 0, end: 4.2, text: " Today we study photosynthesis." },
  { start: 4.2, end: 9, text: "Plants turn light into energy." },
];

before(async () => {
  await start();
  ({ default: User } = await import("../src/models/user.model.js"));
  ({ default: College } = await import("../src/models/college.model.js"));
  ({ default: Department } = await import("../src/models/department.model.js"));
  ({ default: Course } = await import("../src/models/course.model.js"));
  ({ default: AudioLecture } = await import("../src/models/audioLecture.model.js"));
  ({ default: AiJob } = await import("../src/models/aiJob.model.js"));
  ({ default: Transcript } = await import("../src/models/transcript.model.js"));
  ({ hashPassword } = await import("../src/services/password.service.js"));

  // Cloudinary stand-in
  const { default: cloudinary } = await import("../src/config/cloudinary.js");
  cloudinary.uploader.upload = async (filePath) => {
    const bytes = fs.statSync(filePath).size;
    uploads.push({ name: path.basename(filePath), bytes });
    return { secure_url: `https://media.test/${uploads.length}${path.extname(filePath)}`, bytes };
  };
  cloudinary.uploader.upload_stream = (opts, cb) =>
    new Writable({
      write(c, e, next) { next(); },
      final(next) { cb(null, { secure_url: `https://media.test/slide-${uploads.length}.webp` }); next(); },
    });

  const college = await College.create({ name: "AI College" });
  const dept = await Department.create({ name: "CSE", college_id: college._id });
  const base = { password: await hashPassword(PW), isVerified: true, approvalStatus: "approved", college_id: college._id, department_id: dept._id };
  teacher = await User.create({ ...base, role: "Teacher", fullName: "T", email: "t@ai.io" });
  await User.create({ ...base, role: "Teacher", fullName: "Other", email: "other@ai.io" });
  await User.create({ ...base, role: "Student", fullName: "S", email: "s@ai.io" });
  course = await Course.create({ course_name: "Biology", faculty_id: teacher._id, college_id: college._id, department_id: dept._id });

  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "veda-ai-"));
  await run(ffmpegStatic, ["-y", "-f", "lavfi", "-i", "sine=frequency=300:duration=5", path.join(tmp, "talk.mp3")]);
  await sharp({ create: { width: 64, height: 36, channels: 3, background: "#123456" } }).png().toFile(path.join(tmp, "slide.png"));
});

after(async () => {
  fs.rmSync(tmp, { recursive: true, force: true });
  await stop();
});

let lectureId;

describe("worker API authentication", () => {
  test("no token or a wrong token → 401", async () => {
    const body = { workerId: "w", types: ["transcribe"] };
    assert.equal((await worker("POST", "/jobs/claim", body, { token: {} })).status, 401);
    assert.equal((await worker("POST", "/jobs/claim", body, { token: { "x-worker-token": "nope" } })).status, 401);
  });

  test("a user's JWT is not a worker token", async () => {
    const res = await fetch(`${baseUrl}/worker/jobs/claim`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await tokenFor("t@ai.io")}` },
      body: JSON.stringify({ workerId: "w", types: ["transcribe"] }),
    });
    assert.equal(res.status, 401);
  });

  test("worker API is off when WORKER_TOKEN is not set", async () => {
    const saved = process.env.WORKER_TOKEN;
    delete process.env.WORKER_TOKEN;
    try {
      assert.equal((await claim("w")).status, 503);
    } finally {
      process.env.WORKER_TOKEN = saved;
    }
  });
});

describe("uploads queue transcription", () => {
  test("audio lecture upload queues a transcribe job with the chosen language", async () => {
    const form = new FormData();
    form.append("title", "Photosynthesis");
    form.append("timestamps", "[0]");
    form.append("course_id", String(course._id));
    form.append("language", "hi");
    form.append("audio", new Blob([fs.readFileSync(path.join(tmp, "talk.mp3"))]), "talk.mp3");
    form.append("slides", new Blob([fs.readFileSync(path.join(tmp, "slide.png"))]), "slide.png");
    const res = await fetch(`${baseUrl}/lectures/upload`, {
      method: "POST",
      headers: { authorization: `Bearer ${await tokenFor("t@ai.io")}` },
      body: form,
    });
    assert.equal(res.status, 201);
    lectureId = (await res.json()).data._id;

    const job = await AiJob.findOne({ lectureId, type: "transcribe" });
    assert.equal(job.status, "queued");
    assert.equal(job.params.language, "hi");
  });

  test("the lecture reports transcript status 'processing'", async () => {
    const r = await api("GET", `/lectures/audio/${lectureId}`, { token: await tokenFor("s@ai.io") });
    assert.equal(r.data.data.transcript.status, "processing");
  });
});

describe("claiming jobs", () => {
  test("empty queue for other types → 204", async () => {
    assert.equal((await claim("w1", ["generate_notes"])).status, 204);
  });

  test("two workers claiming at once get the job exactly once", async () => {
    const [a, b] = await Promise.all([claim("w1", ["transcribe"]), claim("w2", ["transcribe"])]);
    const statuses = [a.status, b.status].sort();
    assert.deepEqual(statuses, [200, 204]);
    const won = a.status === 200 ? a : b;
    assert.equal(won.data.job.type, "transcribe");
    assert.equal(won.data.inputs.language, "hi");
    assert.match(won.data.inputs.mediaUrl, /^https:\/\/media\.test\//);
  });

  test("heartbeat from a worker that doesn't hold the job → 409", async () => {
    const job = await AiJob.findOne({ lectureId, type: "transcribe" });
    const other = job.lockedBy === "w1" ? "w2" : "w1";
    assert.equal((await worker("POST", `/jobs/${job._id}/heartbeat`, { workerId: other })).status, 409);
    assert.equal((await worker("POST", `/jobs/${job._id}/heartbeat`, { workerId: job.lockedBy })).status, 200);
  });

  test("a job whose worker went silent is handed to another worker; the old worker can't complete it", async () => {
    const job = await AiJob.findOne({ lectureId, type: "transcribe" });
    const first = job.lockedBy;
    await AiJob.updateOne({ _id: job._id }, { lockedUntil: new Date(Date.now() - 1000) });

    const again = await claim("w3", ["transcribe"]);
    assert.equal(again.status, 200);
    assert.equal(again.data.job.attempts, 2);
    assert.equal((await complete(job._id, first, { segments: SEGMENTS })).status, 409);
  });
});

describe("transcripts", () => {
  test("invalid results fail the job immediately", async () => {
    const extra = await AudioLecture.create({
      title: "Bad", faculty_id: teacher._id, course_id: course._id, originalSize: 1, audio: "https://media.test/x.mp3",
    });
    const job = await AiJob.create({ type: "transcribe", lectureType: "audio", lectureId: extra._id });
    // older jobs first: finish the photosynthesis job before claiming this one
    const r1 = await complete((await AiJob.findOne({ lectureId, type: "transcribe" }))._id, "w3", {
      language: "en",
      model: "whisper.cpp base",
      segments: SEGMENTS,
    });
    assert.equal(r1.status, 200);

    const c = await claim("w1", ["transcribe"]);
    assert.equal(String(c.data.job.id), String(job._id));
    const bad = await complete(job._id, "w1", { segments: [{ start: 5, end: 1, text: "backwards" }] });
    assert.equal(bad.status, 400);
    assert.equal((await AiJob.findById(job._id)).status, "failed");
  });

  test("the transcript is served with versioned caching and as WebVTT", async () => {
    const token = await tokenFor("s@ai.io");
    const r = await api("GET", `/lectures/audio/${lectureId}/transcript?v=1`, { token });
    assert.equal(r.status, 200);
    assert.equal(r.data.version, 1);
    assert.equal(r.data.segments[0].text, "Today we study photosynthesis.", "text is trimmed");
    assert.match(r.headers.get("cache-control"), /immutable/);

    const vtt = await fetch(`${baseUrl}/lectures/audio/${lectureId}/transcript?format=vtt`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const text = await vtt.text();
    assert.match(vtt.headers.get("content-type"), /text\/vtt/);
    assert.match(text, /^WEBVTT/);
    assert.match(text, /00:00:04\.200 --> 00:00:09\.000/);

    const lecture = await api("GET", `/lectures/audio/${lectureId}`, { token });
    assert.deepEqual(lecture.data.data.transcript, { status: "ready", version: 1, words: 9 });
  });

  test("transcripts need a login", async () => {
    assert.equal((await api("GET", `/lectures/audio/${lectureId}/transcript`)).status, 401);
  });

  test("students' course list includes the transcript status", async () => {
    const r = await api("GET", `/students/audiocourses/${course._id}/lectures`, { token: await tokenFor("s@ai.io") });
    const lec = r.data.lectures.find((l) => String(l._id) === String(lectureId));
    assert.equal(lec.transcript.status, "ready");
  });
});

describe("failures and retry", () => {
  let jobId, failLectureId;

  test("retryable failures go back to the queue until 3 attempts, then fail", async () => {
    const lec = await AudioLecture.create({
      title: "Flaky", faculty_id: teacher._id, course_id: course._id, originalSize: 1, audio: "https://media.test/y.mp3",
    });
    failLectureId = lec._id;
    jobId = (await AiJob.create({ type: "transcribe", lectureType: "audio", lectureId: lec._id }))._id;

    const statuses = [];
    for (let i = 0; i < 3; i++) {
      const c = await claim("w1", ["transcribe"]);
      assert.equal(String(c.data.job.id), String(jobId));
      statuses.push((await worker("POST", `/jobs/${jobId}/fail`, { workerId: "w1", error: "whisper crashed", retryable: true })).data.status);
    }
    assert.deepEqual(statuses, ["queued", "queued", "failed"]);
  });

  test("teacher sees the failure and can retry; other teachers can't", async () => {
    const list = await api("GET", "/teacher/lectures", { token: await tokenFor("t@ai.io") });
    const flaky = list.data.lectures.find((l) => String(l._id) === String(failLectureId));
    assert.equal(flaky.transcript.status, "failed");
    assert.match(flaky.transcript.error, /whisper crashed/);

    assert.equal((await api("POST", `/lectures/audio/${failLectureId}/ai/retry`, { token: await tokenFor("other@ai.io") })).status, 404);
    assert.equal((await api("POST", `/lectures/audio/${failLectureId}/ai/retry`, { token: await tokenFor("t@ai.io") })).status, 200);
    const job = await AiJob.findById(jobId);
    assert.equal(job.status, "queued");
    assert.equal(job.attempts, 0);
  });

  test("jobs for deleted lectures are failed and skipped", async () => {
    await AudioLecture.deleteOne({ _id: failLectureId });
    assert.equal((await claim("w1", ["transcribe"])).status, 204);
    assert.equal((await AiJob.findById(jobId)).error, "Lecture no longer exists");
  });
});

describe("transcode_audio (Opus backfill)", () => {
  test("the worker's Opus file replaces the lecture audio; the old file is kept as fallback", async () => {
    const old = await AudioLecture.create({
      title: "Old MP3", faculty_id: teacher._id, course_id: course._id, originalSize: 1,
      audio: "https://media.test/old.mp3", audioMime: "audio/mpeg",
    });
    const job = await AiJob.create({ type: "transcode_audio", lectureType: "audio", lectureId: old._id });
    const c = await claim("w1", ["transcode_audio"]);
    assert.equal(c.data.inputs.mediaUrl, "https://media.test/old.mp3");

    const opusPath = path.join(tmp, "speech.webm");
    await run(ffmpegStatic, ["-y", "-i", path.join(tmp, "talk.mp3"), "-ac", "1", "-c:a", "libopus", "-b:a", "24k", opusPath]);
    const r = await complete(job._id, "w1", {}, opusPath);
    assert.equal(r.status, 200);

    const updated = await AudioLecture.findById(old._id);
    assert.equal(updated.audioOriginal, "https://media.test/old.mp3");
    assert.match(updated.audioMime, /opus/);
    assert.notEqual(updated.audio, "https://media.test/old.mp3");
  });
});

describe("npm run ai:backfill", () => {
  test("queues missing work once, and is safe to repeat", async () => {
    const legacy = await AudioLecture.create({
      title: "Legacy", faculty_id: teacher._id, course_id: course._id, originalSize: 1, audio: "https://media.test/legacy.mp3",
    });
    const env = { ...process.env };
    await run("node", ["src/scripts/aiBackfill.js"], { env });
    await run("node", ["src/scripts/aiBackfill.js"], { env });

    const jobs = await AiJob.find({ lectureId: legacy._id });
    assert.deepEqual(jobs.map((j) => j.type).sort(), ["transcode_audio", "transcribe"]);
    assert.equal(await Transcript.countDocuments({ lectureId: legacy._id }), 0);
  });
});
