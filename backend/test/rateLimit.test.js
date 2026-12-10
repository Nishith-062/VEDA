// Rate limits on auth endpoints. Separate file = separate process = fresh limiter state.
process.env.LOGIN_RATE_LIMIT = "3";
process.env.EMAIL_RATE_LIMIT = "2";

const { start, stop, api } = await import("./helpers.js");
const { test, before, after } = await import("node:test");
const { default: assert } = await import("node:assert/strict");

before(start);
after(stop);

test("failed logins are limited per IP", async () => {
  const statuses = [];
  for (let i = 0; i < 4; i++) {
    statuses.push((await api("POST", "/user/login", { body: { email: "nobody@x.io", password: "wrongpass1" } })).status);
  }
  assert.deepEqual(statuses, [400, 400, 400, 429]);
});

test("email-sending endpoints are limited per IP", async () => {
  const statuses = [];
  for (let i = 0; i < 3; i++) {
    statuses.push((await api("POST", "/user/forgot-password", { body: { email: `x${i}@x.io` } })).status);
  }
  assert.deepEqual(statuses, [200, 200, 429]);
});
