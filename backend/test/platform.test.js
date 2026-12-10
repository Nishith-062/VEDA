// Phase 2 (platform) — C2 multiple courses per teacher, department names per college,
// migrations, L1 speech audio transcoding, gzip compression.
import { start, stop, api, baseUrl } from "./helpers.js";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import mongoose from "mongoose";
import ffmpegStatic from "ffmpeg-static";

const run = promisify(execFile);
const PW = "password123";

let User, College, Department, Course, LiveClass, hashPassword;
let college, otherCollege, dept, teacher, teacher2, student;

const tokenFor = async (email) =>
  (await api("POST", "/user/login", { body: { email, password: PW } })).data.token;

const makeUser = async (fields) =>
  User.create({
    fullName: fields.email.split("@")[0],
    password: await hashPassword(PW),
    isVerified: true,
    approvalStatus: "approved",
    ...fields,
  });

before(async () => {
  await start();
  ({ default: User } = await import("../src/models/user.model.js"));
  ({ default: College } = await import("../src/models/college.model.js"));
  ({ default: Department } = await import("../src/models/department.model.js"));
  ({ default: Course } = await import("../src/models/course.model.js"));
  ({ default: LiveClass } = await import("../src/models/liveClass.model.js"));
  ({ hashPassword } = await import("../src/services/password.service.js"));
  await Promise.all([Course.init(), Department.init()]); // build schema indexes

  college = await College.create({ name: "Main College" });
  otherCollege = await College.create({ name: "Other College" });
  dept = await Department.create({ name: "CSE", college_id: college._id });
  await makeUser({ role: "Admin", email: "admin@p.io", college_id: college._id });
  await makeUser({ role: "Admin", email: "admin-other@p.io", college_id: otherCollege._id });
  teacher = await makeUser({ role: "Teacher", email: "t1@p.io", college_id: college._id, department_id: dept._id });
  teacher2 = await makeUser({ role: "Teacher", email: "t2@p.io", college_id: college._id, department_id: dept._id });
  student = await makeUser({ role: "Student", email: "s@p.io", college_id: college._id, department_id: dept._id });
});

after(stop);

// ---------------------------------------------------------------- C2
describe("C2 — multiple courses per teacher", () => {
  let physics, maths, otherTeachersCourse;

  test("an admin can give one teacher two courses", async () => {
    const token = await tokenFor("admin@p.io");
    const create = (course_name, faculty_id) =>
      api("POST", "/admin/courses", { token, body: { course_name, department_id: dept._id, faculty_id } });

    const a = await create("Physics", teacher._id);
    const b = await create("Maths", teacher._id);
    const c = await create("Biology", teacher2._id);
    assert.equal(a.status, 201);
    assert.equal(b.status, 201, JSON.stringify(b.data));
    physics = a.data.course;
    maths = b.data.course;
    otherTeachersCourse = c.data.course;
  });

  test("GET /teacher/courses lists only my courses", async () => {
    const r = await api("GET", "/teacher/courses", { token: await tokenFor("t1@p.io") });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.courses.map((c) => c.course_name), ["Maths", "Physics"]);
  });

  test("students can't call teacher endpoints", async () => {
    const r = await api("GET", "/teacher/courses", { token: await tokenFor("s@p.io") });
    assert.equal(r.status, 403);
  });

  test("with several courses, scheduling without a course asks to choose one", async () => {
    const r = await api("POST", "/live-class", {
      token: await tokenFor("t1@p.io"),
      body: { title: "Class", startTime: new Date() },
    });
    assert.equal(r.status, 400);
    assert.match(r.data.message, /choose a course/i);
  });

  test("scheduling into another teacher's course is forbidden", async () => {
    const r = await api("POST", "/live-class", {
      token: await tokenFor("t1@p.io"),
      body: { title: "Class", startTime: new Date(), course_id: otherTeachersCourse._id },
    });
    assert.equal(r.status, 403);
  });

  test("scheduling into my chosen course stores that course", async () => {
    const r = await api("POST", "/live-class", {
      token: await tokenFor("t1@p.io"),
      body: { title: "Maths class", startTime: new Date(), course_id: maths._id },
    });
    assert.equal(r.status, 201);
    assert.equal(String(r.data.class.course_id), String(maths._id));
  });

  test("a teacher with a single course doesn't need to send course_id (old clients)", async () => {
    const r = await api("POST", "/live-class", {
      token: await tokenFor("t2@p.io"),
      body: { title: "Bio class", startTime: new Date() },
    });
    assert.equal(r.status, 201);
    assert.equal(String(r.data.class.course_id), String(otherTeachersCourse._id));
  });

  test("audio lecture upload into another teacher's course is rejected before anything is uploaded", async () => {
    const uploads = path.join(process.cwd(), "uploads");
    const count = () => (fs.existsSync(uploads) ? fs.readdirSync(uploads).length : 0);
    const before = count();

    const form = new FormData();
    form.append("title", "Lecture");
    form.append("timestamps", "[0]");
    form.append("course_id", String(otherTeachersCourse._id));
    form.append("audio", new Blob(["not really audio"]), "a.mp3");
    form.append("slides", new Blob(["not really an image"]), "s.png");

    const res = await fetch(`${baseUrl}/lectures/upload`, {
      method: "POST",
      headers: { authorization: `Bearer ${await tokenFor("t1@p.io")}` },
      body: form,
    });
    assert.equal(res.status, 403);
    assert.equal(count(), before, "temp files are cleaned up");
  });

  test("physics course still exists (sanity)", async () => {
    assert.ok(await Course.exists({ _id: physics._id }));
  });
});

// ---------------------------------------------------------------- departments
describe("department names are unique per college, not globally", () => {
  test("two colleges can both have a CSE department", async () => {
    const r = await api("POST", "/admin/departments", {
      token: await tokenFor("admin-other@p.io"),
      body: { name: "CSE" },
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
  });

  test("the same college can't have two", async () => {
    const r = await api("POST", "/admin/departments", { token: await tokenFor("admin@p.io"), body: { name: "CSE" } });
    assert.equal(r.status, 400);
  });
});

// ---------------------------------------------------------------- migrations
describe("npm run migrate", () => {
  test("converts the old unique indexes and is safe to run twice", async () => {
    const dbName = "migrate_test";
    const db = mongoose.connection.useDb(dbName).db;
    await db.collection("courses").createIndex({ faculty_id: 1 }, { unique: true });
    await db.collection("departments").createIndex({ name: 1 }, { unique: true });

    const env = { ...process.env, MONGODB_URL: process.env.MONGODB_URL.replace(/\/?$/, `/${dbName}`) };
    await run("node", ["src/scripts/migrate.js"], { env });
    await run("node", ["src/scripts/migrate.js"], { env }); // idempotent

    const courseIdx = await db.collection("courses").indexes();
    const deptIdx = await db.collection("departments").indexes();
    assert.equal(courseIdx.find((i) => i.name === "faculty_id_1").unique, undefined);
    assert.equal(deptIdx.some((i) => i.name === "name_1"), false);
    assert.equal(deptIdx.find((i) => i.name === "college_id_1_name_1").unique, true);
  });
});

// ---------------------------------------------------------------- L1
describe("L1 — speech audio transcoding", () => {
  test("bundled ffmpeg turns a 10-second recording into a small Opus/WebM file", async () => {
    const { transcodeSpeech } = await import("../src/services/media.service.js");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "veda-audio-"));
    const input = path.join(dir, "input.wav");
    const output = path.join(dir, "output.webm");

    // 10 s stereo 44.1 kHz test tone (~1.7 MB WAV)
    await run(ffmpegStatic, ["-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=10", "-ac", "2", "-ar", "44100", input]);
    await transcodeSpeech(input, output);

    const bytes = fs.statSync(output).size;
    const header = fs.readFileSync(output).subarray(0, 4096).toString("latin1");
    assert.ok(header.includes("OpusHead"), "Opus codec");
    assert.ok(header.includes("webm"), "WebM container");
    // 24 kbps × 10 s ≈ 30 KB; allow container overhead
    assert.ok(bytes < 60_000, `expected < 60 KB, got ${bytes}`);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

// ---------------------------------------------------------------- gzip
describe("gzip compression", () => {
  test("large JSON responses are gzipped", async () => {
    await Department.insertMany(
      Array.from({ length: 60 }, (_, i) => ({ name: `Department number ${i}`, college_id: college._id }))
    );
    const res = await fetch(`${baseUrl}/public/colleges`, { headers: { "accept-encoding": "gzip" } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-encoding"), "gzip");
  });
});
