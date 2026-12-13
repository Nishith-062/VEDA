import { test } from "node:test";
import assert from "node:assert/strict";
import { errorText, isAccessError } from "../src/lib/errors.js";

const t = (key) => `<${key}>`;
const fail = (status, data) => ({ response: { status, data } });

test("a 4xx message is shown as is", () => {
  assert.equal(errorText(fail(404, { message: "Class not found" }), t), "Class not found");
  assert.equal(errorText(fail(400, { error: "No file uploaded" }), t), "No file uploaded");
});

test("a 4xx answer without a message gets the plain server message", () => {
  assert.equal(errorText(fail(403, {}), t), "<errServer>");
  assert.equal(errorText(fail(400, { message: "  " }), t), "<errServer>");
});

test("5xx answers never show internal error text", () => {
  assert.equal(errorText(fail(500, { message: "Must supply api_key" }), t), "<errServer>");
  assert.equal(errorText(fail(502, "Bad gateway"), t), "<errServer>");
});

test("a request that never reached the server is a connection problem", () => {
  assert.equal(errorText(new Error("Network Error"), t), "<errNetwork>");
  assert.equal(errorText(undefined, t), "<errNetwork>");
});

test("403 and 404 mean no access; other failures don't", () => {
  assert.equal(isAccessError(fail(403, {})), true);
  assert.equal(isAccessError(fail(404, {})), true);
  assert.equal(isAccessError(fail(500, {})), false);
  assert.equal(isAccessError(new Error("Network Error")), false);
});
