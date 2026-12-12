// Phase 6 — L2 text-only mode: the sizes the download menu needs.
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
let course, tmp, Transcript, measureSlideBytes;

const tokenFor = async (email) => (await api("POST", "/user/login", { body: { email, password: PW } })).data.token;

before(async () => {
  await start();
  const { default: User } = await import("../src/models/user.model.js");
  const { default: College } = await import("../src/models/college.model.js");
  const { default: Department } = await import("../src/models/department.model.js");
  const { default: Course } = await import("../src/models/course.model.js");
  ({ default: Transcript } = await import("../src/models/transcript.model.js"));
  ({ measureSlideBytes } = await import("../src/services/slideBytes.service.js"));
  const { hashPassword } = await import("../src/services/password.service.js");

  const { default: cloudinary } = await import("../src/config/cloudinary.js");
  let n = 0;
  cloudinary.uploader.upload = async (p) => ({ secure_url: `https://media.test/${++n}${path.extname(p)}`, bytes: 1000 });
  cloudinary.uploader.upload_stream = (o, cb) =>
    new Writable({ write(c, e, next) { next(); }, final(next) { cb(null, { secure_url: `https://media.test/s${++n}.webp` }); next(); } });

  const college = await College.create({ name: "Text College" });
  const dept = await Department.create({ name: "PHY", college_id: college._id });
  const base = { password: await hashPassword(PW), isVerified: true, approvalStatus: "approved", college_id: college._id, department_id: dept._id };
  const teacher = await User.create({ ...base, role: "Teacher", fullName: "T", email: "t@txt.io" });
  await User.create({ ...base, role: "Student", fullName: "S", email: "s@txt.io" });
  course = await Course.create({ course_name: "Optics", faculty_id: teacher._id, college_id: college._id, department_id: dept._id });

  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "veda-p6-"));
  await run(ffmpegStatic, ["-y", "-f", "lavfi", "-i", "sine=frequency=300:duration=3", path.join(tmp, "talk.mp3")]);
  await sharp({ create: { width: 64, height: 36, channels: 3, background: "#884422" } }).png().toFile(path.join(tmp, "slide.png"));
});

after(async () => {
  await stop();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("L2 — download sizes", () => {
  let lectureId;

  test("an upload records the total size of its slides", async () => {
    const form = new FormData();
    for (const [k, v] of Object.entries({ title: "Lenses", timestamps: "[0, 1]", course_id: String(course._id) })) form.append(k, v);
    form.append("audio", new Blob([fs.readFileSync(path.join(tmp, "talk.mp3"))]), "talk.mp3");
    for (let i = 0; i < 2; i++) form.append("slides", new Blob([fs.readFileSync(path.join(tmp, "slide.png"))]), `s${i}.png`);
    const res = await fetch(`${baseUrl}/lectures/upload`, { method: "POST", headers: { authorization: `Bearer ${await tokenFor("t@txt.io")}` }, body: form });
    const body = await res.json();
    assert.equal(res.status, 201);
    assert.ok(body.data.slideBytes > 0, "slideBytes stored");
    lectureId = body.data._id;
  });

  test("the student list includes media sizes and the transcript's word count", async () => {
    await Transcript.create({
      lectureType: "audio",
      lectureId,
      segments: [{ start: 0, end: 3, text: "Light bends in lenses" }],
      wordCount: 4,
    });
    const r = await api("GET", `/students/audiocourses/${course._id}/lectures`, { token: await tokenFor("s@txt.io") });
    const lecture = r.data.lectures[0];
    assert.ok(lecture.slideBytes > 0);
    assert.ok(lecture.audioBytes > 0 || lecture.originalSize > 0);
    assert.deepEqual(lecture.transcript, { status: "ready", version: 1, words: 4 });
  });
});

describe("L2 — slide size backfill", () => {
  const fakeFetch = (sizes) => async (url) => ({
    ok: sizes[url] !== undefined,
    headers: { get: () => (sizes[url] == null ? null : String(sizes[url])) },
  });
  const slides = [{ slideUrl: "a" }, { slideUrl: "b" }];

  test("adds up the sizes from HEAD requests", async () => {
    assert.equal(await measureSlideBytes(slides, fakeFetch({ a: 1000, b: 2500 })), 3500);
  });

  test("gives up (keeps the estimate) when any size is unknown", async () => {
    assert.equal(await measureSlideBytes(slides, fakeFetch({ a: 1000 })), null);
    assert.equal(await measureSlideBytes(slides, fakeFetch({ a: 1000, b: null })), null);
    assert.equal(await measureSlideBytes(slides, async () => { throw new Error("offline"); }), null);
  });
});
