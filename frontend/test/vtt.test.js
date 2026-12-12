import { test } from "node:test";
import assert from "node:assert/strict";
import { toVtt } from "../src/lib/vtt.js";

test("toVtt writes numbered cues with hh:mm:ss.mmm times", () => {
  const vtt = toVtt([
    { start: 0, end: 4.2, text: "Hello" },
    { start: 3725.5, end: 3730, text: "a --> b" },
  ]);
  assert.equal(
    vtt,
    "WEBVTT\n\n1\n00:00:00.000 --> 00:00:04.200\nHello\n\n2\n01:02:05.500 --> 01:02:10.000\na → b\n"
  );
});
