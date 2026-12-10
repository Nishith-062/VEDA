// Phase 1 (accounts) — F1 secure account creation, F2 verification expiry/resend,
// C1 forgot/reset/change password. Runs against an in-memory MongoDB.
import { start, stop, api, sleep, lastEmailToken, emailCount } from "./helpers.js";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

let User, College, Department, Course, hashPassword, hashOneTimeToken;
let collegeA, collegeB, deptA, deptB, adminA, adminB;

const PW = "password123";

const login = (email, password = PW) => api("POST", "/user/login", { body: { email, password } });
const tokenFor = async (email, password = PW) => (await login(email, password)).data.token;

// Creates a user directly in the database (bypassing signup)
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
  ({ hashPassword } = await import("../src/services/password.service.js"));
  ({ hashOneTimeToken } = await import("../src/services/oneTimeToken.service.js"));

  collegeA = await College.create({ name: "College A" });
  collegeB = await College.create({ name: "College B" });
  deptA = await Department.create({ name: "CSE-A", college_id: collegeA._id });
  deptB = await Department.create({ name: "CSE-B", college_id: collegeB._id });
  adminA = await makeUser({ role: "Admin", email: "admin-a@x.io", college_id: collegeA._id });
  adminB = await makeUser({ role: "Admin", email: "admin-b@x.io", college_id: collegeB._id });
});

after(stop);

// ---------------------------------------------------------------- F1
describe("F1 — signup", () => {
  test("public signup as Admin is rejected", async () => {
    const r = await api("POST", "/user/signup", {
      body: { role: "Admin", fullName: "Evil", email: "evil@x.io", password: PW, department_id: deptA._id },
    });
    assert.equal(r.status, 400);
    assert.equal(await User.exists({ email: "evil@x.io" }), null);
  });

  test("short password is rejected", async () => {
    const r = await api("POST", "/user/signup", {
      body: { role: "Student", fullName: "S", email: "short@x.io", password: "1234567", department_id: deptA._id },
    });
    assert.equal(r.status, 400);
  });

  test("student signup takes college from the department, ignoring a forged college_id", async () => {
    const r = await api("POST", "/user/signup", {
      body: {
        role: "Student",
        fullName: "Stu",
        email: "Stu@X.io",
        password: PW,
        department_id: deptA._id,
        college_id: collegeB._id, // forged
      },
    });
    assert.equal(r.status, 201);
    const user = await User.findOne({ email: "stu@x.io" });
    assert.ok(user, "email is stored lower-case");
    assert.equal(String(user.college_id), String(collegeA._id));
    assert.equal(user.department_name, "CSE-A");
    assert.equal(user.isVerified, false);
    assert.ok((await Department.findById(deptA._id)).students.some((id) => id.equals(user._id)));
    assert.ok(await lastEmailToken("stu@x.io"), "verification email sent");
  });

  test("signup without a department is rejected", async () => {
    const r = await api("POST", "/user/signup", {
      body: { role: "Student", fullName: "S", email: "nodept@x.io", password: PW },
    });
    assert.equal(r.status, 400);
  });

  test("teacher signup is pending, creates the course, and can't log in until approved", async () => {
    const noCourse = await api("POST", "/user/signup", {
      body: { role: "Teacher", fullName: "T", email: "teach@x.io", password: PW, department_id: deptA._id },
    });
    assert.equal(noCourse.status, 400, "course name required");

    const r = await api("POST", "/user/signup", {
      body: {
        role: "Teacher",
        fullName: "Teach",
        email: "teach@x.io",
        password: PW,
        department_id: deptA._id,
        course_name: "Physics",
      },
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.pendingApproval, true);

    const teacher = await User.findOne({ email: "teach@x.io" });
    assert.equal(teacher.approvalStatus, "pending");
    assert.ok(await Course.exists({ faculty_id: teacher._id, course_name: "Physics" }));

    // verify the email, then try to log in
    await api("GET", `/user/verify/${await lastEmailToken("teach@x.io")}`);
    const l = await login("teach@x.io");
    assert.equal(l.status, 403);
    assert.equal(l.data.code, "PENDING_APPROVAL");
  });
});

describe("F1 — teacher approval", () => {
  test("pending list is scoped to the admin's college and shows the requested course", async () => {
    const a = await api("GET", "/admin/teachers/pending", { token: await tokenFor("admin-a@x.io") });
    assert.equal(a.status, 200);
    const t = a.data.teachers.find((x) => x.email === "teach@x.io");
    assert.equal(t?.course_name, "Physics");

    const b = await api("GET", "/admin/teachers/pending", { token: await tokenFor("admin-b@x.io") });
    assert.equal(b.data.teachers.length, 0);
  });

  test("another college's admin can't approve", async () => {
    const teacher = await User.findOne({ email: "teach@x.io" });
    const r = await api("POST", `/admin/teachers/${teacher._id}/approve`, {
      token: await tokenFor("admin-b@x.io"),
    });
    assert.equal(r.status, 404);
  });

  test("approval lets the teacher log in and links them to the department", async () => {
    const teacher = await User.findOne({ email: "teach@x.io" });
    const r = await api("POST", `/admin/teachers/${teacher._id}/approve`, {
      token: await tokenFor("admin-a@x.io"),
    });
    assert.equal(r.status, 200);
    assert.equal((await login("teach@x.io")).status, 200);

    const dept = await Department.findById(deptA._id);
    const course = await Course.findOne({ faculty_id: teacher._id });
    assert.ok(dept.faculty.some((id) => id.equals(teacher._id)));
    assert.ok(dept.courses.some((id) => id.equals(course._id)));
  });

  test("rejection deletes the request and its course", async () => {
    await api("POST", "/user/signup", {
      body: {
        role: "Teacher",
        fullName: "Nope",
        email: "nope@x.io",
        password: PW,
        department_id: deptA._id,
        course_name: "Chem",
      },
    });
    const t = await User.findOne({ email: "nope@x.io" });
    const r = await api("POST", `/admin/teachers/${t._id}/reject`, { token: await tokenFor("admin-a@x.io") });
    assert.equal(r.status, 200);
    assert.equal(await User.exists({ email: "nope@x.io" }), null);
    assert.equal(await Course.exists({ faculty_id: t._id }), null);
  });
});

describe("F1 — admin actions are limited to the admin's college", () => {
  test("can't read another college's department", async () => {
    const r = await api("GET", `/admin/departments/${deptB._id}`, { token: await tokenFor("admin-a@x.io") });
    assert.equal(r.status, 404);
  });

  test("malformed id gives 404, not 500", async () => {
    const r = await api("GET", "/admin/departments/not-an-id", { token: await tokenFor("admin-a@x.io") });
    assert.equal(r.status, 404);
  });

  test("can't create a student in another college's department", async () => {
    const r = await api("POST", "/admin/students", {
      token: await tokenFor("admin-a@x.io"),
      body: { fullName: "X", email: "x1@x.io", password: PW, department_id: deptB._id },
    });
    assert.equal(r.status, 404);
  });

  test("can't delete another college's student", async () => {
    const s = await makeUser({ role: "Student", email: "b-student@x.io", college_id: collegeB._id, department_id: deptB._id });
    const r = await api("DELETE", `/admin/students/${s._id}`, { token: await tokenFor("admin-a@x.io") });
    assert.equal(r.status, 404);
    assert.ok(await User.exists({ _id: s._id }));
  });

  test("admin-created student can log in straight away; duplicate email is a clean 400", async () => {
    const token = await tokenFor("admin-a@x.io");
    const r = await api("POST", "/admin/students", {
      token,
      body: { fullName: "New", email: "made@x.io", password: PW, department_id: deptA._id },
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.student.password, undefined, "no password hash in the response");
    assert.equal((await login("made@x.io")).status, 200);

    const dup = await api("POST", "/admin/students", {
      token,
      body: { fullName: "New", email: "made@x.io", password: PW, department_id: deptA._id },
    });
    assert.equal(dup.status, 400);
  });
});

describe("F1 — admin invites", () => {
  test("invited admin sets a password via the link and belongs to the inviter's college", async () => {
    const r = await api("POST", "/admin/admins", {
      token: await tokenFor("admin-a@x.io"),
      body: { fullName: "Second Admin", email: "admin2@x.io" },
    });
    assert.equal(r.status, 201);

    const token = await lastEmailToken("admin2@x.io");
    assert.ok(token, "invite email sent");
    assert.equal((await login("admin2@x.io")).status, 400, "no usable password before the link is used");

    const set = await api("POST", "/user/reset-password", { body: { token, password: "brandnew123" } });
    assert.equal(set.status, 200);

    const l = await login("admin2@x.io", "brandnew123");
    assert.equal(l.status, 200);
    assert.equal(l.data.user.role, "Admin");
    assert.equal(String(l.data.user.college_id), String(collegeA._id));
    assert.ok((await College.findById(collegeA._id)).managers.some((id) => id.equals(l.data.user._id)));
  });

  test("non-admins can't invite admins", async () => {
    const r = await api("POST", "/admin/admins", {
      token: await tokenFor("made@x.io"),
      body: { fullName: "X", email: "x2@x.io" },
    });
    assert.equal(r.status, 403);
  });
});

describe("F1 — public colleges list", () => {
  test("lists colleges with departments and is cacheable", async () => {
    const r = await api("GET", "/public/colleges");
    assert.equal(r.status, 200);
    const a = r.data.colleges.find((c) => c.name === "College A");
    assert.deepEqual(a.departments.map((d) => d.name), ["CSE-A"]);
    assert.match(r.headers.get("cache-control"), /max-age=3600/);
  });
});

// ---------------------------------------------------------------- F2
describe("F2 — email verification", () => {
  test("valid link verifies; opening it again says already verified", async () => {
    const token = await lastEmailToken("stu@x.io");
    const r = await api("GET", `/user/verify/${token}`);
    assert.equal(r.status, 200);
    assert.equal((await User.findOne({ email: "stu@x.io" })).isVerified, true);
    const again = await api("GET", `/user/verify/${token}`);
    assert.equal(again.status, 200);
    assert.match(again.data.message, /already verified/i);
  });

  test("unknown link → 400 TOKEN_INVALID", async () => {
    const r = await api("GET", "/user/verify/deadbeef");
    assert.equal(r.status, 400);
    assert.equal(r.data.code, "TOKEN_INVALID");
  });

  test("expired link → 410 TOKEN_EXPIRED and does not verify", async () => {
    const u = await makeUser({
      role: "Student",
      email: "late@x.io",
      isVerified: false,
      verificationTokenHash: hashOneTimeToken("oldtoken"),
      verificationTokenExpires: new Date(Date.now() - 1000),
    });
    const r = await api("GET", "/user/verify/oldtoken");
    assert.equal(r.status, 410);
    assert.equal(r.data.code, "TOKEN_EXPIRED");
    assert.equal((await User.findById(u._id)).isVerified, false);
  });

  test("links sent before hashing (raw token in DB) still work until they expire", async () => {
    await makeUser({
      role: "Student",
      email: "legacy@x.io",
      isVerified: false,
      verificationToken: "legacyraw",
      verificationTokenExpires: new Date(Date.now() + 60_000),
    });
    const r = await api("GET", "/user/verify/legacyraw");
    assert.equal(r.status, 200);
  });

  test("the raw token is never stored", async () => {
    await api("POST", "/user/signup", {
      body: { role: "Student", fullName: "H", email: "hash@x.io", password: PW, department_id: deptA._id },
    });
    const token = await lastEmailToken("hash@x.io");
    const u = await User.findOne({ email: "hash@x.io" });
    assert.equal(u.verificationTokenHash, hashOneTimeToken(token));
    assert.ok(!JSON.stringify(u.toObject()).includes(token));
  });

  test("unverified login with the right password → 403 EMAIL_NOT_VERIFIED; wrong password → 400", async () => {
    const ok = await login("hash@x.io");
    assert.equal(ok.status, 403);
    assert.equal(ok.data.code, "EMAIL_NOT_VERIFIED");
    assert.equal((await login("hash@x.io", "wrongpass1")).status, 400);
  });

  test("resend: same answer for unknown emails, sends nothing", async () => {
    const r = await api("POST", "/user/resend-verification", { body: { email: "ghost@x.io" } });
    assert.equal(r.status, 200);
    assert.equal(await emailCount("ghost@x.io"), 0);
  });

  test("resend respects a 60-second cooldown, then sends a working link", async () => {
    const before = await emailCount("late@x.io");
    await api("POST", "/user/resend-verification", { body: { email: "late@x.io" } });
    await api("POST", "/user/resend-verification", { body: { email: "late@x.io" } });
    assert.equal(await emailCount("late@x.io"), before + 1, "only one email inside the cooldown");

    const r = await api("GET", `/user/verify/${await lastEmailToken("late@x.io")}`);
    assert.equal(r.status, 200);
  });

  test("signing up again with an unverified email re-sends instead of failing", async () => {
    await User.updateOne({ email: "hash@x.io" }, { verificationSentAt: new Date(Date.now() - 120_000) });
    const before = await emailCount("hash@x.io");
    const r = await api("POST", "/user/signup", {
      body: { role: "Student", fullName: "H", email: "hash@x.io", password: PW, department_id: deptA._id },
    });
    assert.equal(r.status, 201);
    assert.equal(await emailCount("hash@x.io"), before + 1);
  });

  test("a verified email can't sign up again", async () => {
    const r = await api("POST", "/user/signup", {
      body: { role: "Student", fullName: "S", email: "stu@x.io", password: PW, department_id: deptA._id },
    });
    assert.equal(r.status, 400);
  });
});

// ---------------------------------------------------------------- C1
describe("C1 — forgot / reset / change password", () => {
  test("forgot: same answer for unknown emails, sends nothing", async () => {
    const r = await api("POST", "/user/forgot-password", { body: { email: "ghost@x.io" } });
    assert.equal(r.status, 200);
    assert.equal(await emailCount("ghost@x.io"), 0);
  });

  test("reset works once, changes the password, and logs out older sessions", async () => {
    const oldJwt = await tokenFor("stu@x.io");
    await sleep(1100); // JWT iat has 1-second resolution

    await api("POST", "/user/forgot-password", { body: { email: "stu@x.io" } });
    const token = await lastEmailToken("stu@x.io");

    assert.equal(
      (await api("POST", "/user/reset-password", { body: { token, password: "short" } })).status,
      400,
      "password rules apply"
    );

    const r = await api("POST", "/user/reset-password", { body: { token, password: "newpass123" } });
    assert.equal(r.status, 200);

    assert.equal((await login("stu@x.io")).status, 400, "old password no longer works");
    assert.equal((await login("stu@x.io", "newpass123")).status, 200);
    assert.equal((await api("GET", "/user/check", { token: oldJwt })).status, 401, "old session rejected");

    const reuse = await api("POST", "/user/reset-password", { body: { token, password: "another123" } });
    assert.equal(reuse.status, 400, "link is single-use");
  });

  test("expired reset link → 410", async () => {
    await User.updateOne(
      { email: "made@x.io" },
      { resetTokenHash: hashOneTimeToken("expiredreset"), resetTokenExpires: new Date(Date.now() - 1000) }
    );
    const r = await api("POST", "/user/reset-password", { body: { token: "expiredreset", password: "whatever123" } });
    assert.equal(r.status, 410);
  });

  test("change password: needs the current one, returns a working token, ends other sessions", async () => {
    const oldJwt = await tokenFor("made@x.io");
    await sleep(1100);

    const wrong = await api("POST", "/user/change-password", {
      token: oldJwt,
      body: { currentPassword: "nottheone1", newPassword: "changed123" },
    });
    assert.equal(wrong.status, 400);

    const r = await api("POST", "/user/change-password", {
      token: oldJwt,
      body: { currentPassword: PW, newPassword: "changed123" },
    });
    assert.equal(r.status, 200);
    assert.equal((await api("GET", "/user/check", { token: r.data.token })).status, 200, "new token works");
    assert.equal((await api("GET", "/user/check", { token: oldJwt })).status, 401, "old token rejected");
    assert.equal((await login("made@x.io", "changed123")).status, 200);
  });

  test("API responses never include password or token fields", async () => {
    const l = await login("made@x.io", "changed123");
    for (const field of ["password", "verificationTokenHash", "resetTokenHash", "passwordChangedAt"]) {
      assert.equal(field in l.data.user, false, field);
    }
  });
});

// ---------------------------------------------------------------- scripts
describe("scripts", () => {
  const env = () => ({ ...process.env });

  test("create-admin creates the college and prints a working set-password link", async () => {
    const { stdout } = await run(
      "node",
      ["src/scripts/createAdmin.js", "--email", "Head@New.edu", "--name", "Dr. Head", "--college", "New College"],
      { env: env() }
    );
    const link = stdout.match(/reset-password\/([a-f0-9]+)/);
    assert.ok(link, stdout);

    const admin = await User.findOne({ email: "head@new.edu" });
    const college = await College.findOne({ name: "New College" });
    assert.equal(admin.role, "Admin");
    assert.equal(String(admin.college_id), String(college._id));

    const set = await api("POST", "/user/reset-password", { body: { token: link[1], password: "headpass123" } });
    assert.equal(set.status, 200);
    assert.equal((await login("head@new.edu", "headpass123")).status, 200);
  });

  test("create-admin refuses an existing email", async () => {
    await assert.rejects(
      run("node", ["src/scripts/createAdmin.js", "--email", "head@new.edu", "--name", "X", "--college", "New College"], {
        env: env(),
      })
    );
  });

  test("audit-admins lists admins", async () => {
    const { stdout } = await run("node", ["src/scripts/auditAdmins.js"], { env: env() });
    assert.match(stdout, /admin-a@x\.io/);
    assert.match(stdout, /head@new\.edu/);
  });
});

