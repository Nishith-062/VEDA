import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReadingBlocks } from "../src/lib/reading.js";

const segments = [
  { start: 0, end: 4, text: "Welcome." },
  { start: 5, end: 20, text: "Plants need light." },
  { start: 30, end: 50, text: "Chlorophyll is green." },
  { start: 130, end: 140, text: "Summary time." },
];

test("audio: one block per slide with its notes and what was said on it", () => {
  const blocks = buildReadingBlocks({
    lectureType: "audio",
    slides: [
      { slideNumber: 1, startTime: 3, slideUrl: "s1.webp" },
      { slideNumber: 2, startTime: 25, slideUrl: null },
    ],
    segments,
    notes: { sections: [{ slideNumber: 2, points: ["Chlorophyll"] }] },
  });
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].text, "Welcome. Plants need light.", "speech before slide 1's time goes to slide 1");
  assert.equal(blocks[0].imageUrl, "s1.webp");
  assert.deepEqual(blocks[1].points, ["Chlorophyll"]);
  assert.equal(blocks[1].text, "Chlorophyll is green. Summary time.");
  assert.equal(blocks[1].imageUrl, null, "slide image not downloaded");
});

test("old offline records without slide numbers still work", () => {
  const blocks = buildReadingBlocks({ lectureType: "audio", slides: [{ startTime: 0 }, { startTime: 25 }], segments });
  assert.deepEqual(blocks.map((b) => b.slideNumber), [1, 2]);
});

test("video: one block per notes section", () => {
  const blocks = buildReadingBlocks({
    lectureType: "video",
    segments,
    notes: { sections: [{ startTime: 30, points: ["Green"] }, { startTime: 0, points: ["Light"] }] },
  });
  assert.deepEqual(blocks.map((b) => b.startTime), [0, 30]);
  assert.equal(blocks[0].text, "Welcome. Plants need light.");
  assert.equal(blocks[1].text, "Chlorophyll is green. Summary time.");
});

test("video without notes: 2-minute parts of transcript, empty parts skipped", () => {
  const blocks = buildReadingBlocks({ lectureType: "video", segments });
  assert.deepEqual(blocks.map((b) => b.startTime), [0, 120]);
  assert.equal(blocks[1].text, "Summary time.");
  assert.deepEqual(buildReadingBlocks({ lectureType: "video", segments: [] }), []);
});
