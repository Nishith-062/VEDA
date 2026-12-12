import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTime } from "../src/lib/time.js";

test("parseTime accepts seconds, m:ss and h:mm:ss", () => {
  assert.equal(parseTime("75"), 75);
  assert.equal(parseTime("1:15"), 75);
  assert.equal(parseTime(" 1:01:15 "), 3675);
  assert.equal(parseTime("0:07.5"), 7.5);
});

test("parseTime rejects anything else", () => {
  for (const bad of ["", "abc", "1:-5", "1::2", "1:2:3:4"]) assert.equal(parseTime(bad), null, bad);
});
