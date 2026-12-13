// Unexpected errors are logged on the server and never sent to the client.
import { start, stop, api, baseUrl } from "./helpers.js";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";

const SECRET = "Must supply api_key (secret internal detail)";
let User, College, LiveClass, hashPassword, SERVER_ERROR_MESSAGE;
let teacherToken;

// Makes `Model[method]` throw SECRET for the duration of `fn`
const failing = async (Model, method, fn) => {
  const original = Model[method];
  Model[method] = () => {
    throw new Error(SECRET);
  };
  const quiet = console.error;
  console.error = () => {}; // the helper logs the error; keep the test output clean
  try {
    return await fn();
  } finally {
    Model[method] = original;
    console.error = quiet;
  }
};

before(async () => {
  await start();
  ({ default: User } = await import("../src/models/user.model.js"));
  ({ default: College } = await import("../src/models/college.model.js"));
  ({ default: LiveClass } = await import("../src/models/liveClass.model.js"));
  ({ hashPassword } = await import("../src/services/password.service.js"));
  ({ SERVER_ERROR_MESSAGE } = await import("../src/services/serverError.service.js"));

  const college = await College.create({ name: "Error College" });
  await User.create({
    role: "Teacher",
    fullName: "T",
    email: "teacher@errors.io",
    password: await hashPassword("password123"),
    isVerified: true,
    approvalStatus: "approved",
    college_id: college._id,
  });
  teacherToken = (await api("POST", "/user/login", { body: { email: "teacher@errors.io", password: "password123" } })).data.token;
});

after(stop);

describe("500 responses", () => {
  test("a failing handler sends a plain message, not the error's own text", async () => {
    const r = await failing(College, "find", () => api("GET", "/public/colleges"));
    assert.equal(r.status, 500);
    assert.deepEqual(r.data, { message: SERVER_ERROR_MESSAGE });
    assert.ok(!JSON.stringify(r.data).includes("api_key"));
  });

  test("a route's usual fields are kept", async () => {
    const r = await failing(LiveClass, "find", () => api("GET", "/live-class", { token: teacherToken }));
    assert.equal(r.status, 500);
    assert.deepEqual(r.data, { success: false, message: SERVER_ERROR_MESSAGE });
  });

  test("a failure inside the auth middleware is hidden too", async () => {
    const r = await failing(User, "findById", () => api("GET", "/user/check", { token: teacherToken }));
    assert.equal(r.status, 500);
    assert.deepEqual(r.data, { message: SERVER_ERROR_MESSAGE });
  });
});

describe("errors no route handles", () => {
  test("malformed JSON is a 400 with a JSON body, not an HTML stack trace", async () => {
    const res = await fetch(`${baseUrl}/user/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    assert.equal(res.status, 400);
    assert.match(res.headers.get("content-type"), /application\/json/);
    const body = await res.json();
    assert.equal(typeof body.message, "string");
    assert.ok(!JSON.stringify(body).includes("node_modules"));
  });
});
