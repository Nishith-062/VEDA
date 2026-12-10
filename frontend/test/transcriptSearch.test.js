// Run with: npm test   (Node's built-in test runner; no browser needed)
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize, searchSegments, highlightParts, formatTime } from "../src/lib/transcriptSearch.js";

const segments = [
  { start: 0, end: 4, text: "Good morning class. Today we study photosynthesis." },
  { start: 4, end: 9, text: "Plants use sunlight, water and carbon dioxide" },
  { start: 9, end: 12, text: "to make glucose and oxygen." },
  { start: 12, end: 16, text: "आज हम प्रकाश संश्लेषण पढ़ेंगे।" },
  { start: 16, end: 20, text: "पौधे सूर्य के प्रकाश से भोजन बनाते हैं॥" },
];

test("normalize lower-cases and strips punctuation, including the Devanagari danda", () => {
  assert.equal(normalize("Photosynthesis, Plants!"), "photosynthesis plants");
  assert.equal(normalize("पढ़ेंगे।"), "पढ़ेंगे");
});

test("finds a single word, case-insensitively", () => {
  const r = searchSegments(segments, "PHOTOSYNTHESIS");
  assert.equal(r.length, 1);
  assert.equal(r[0].start, 0);
});

test("all words must appear within nearby segments (a sentence can span two)", () => {
  const r = searchSegments(segments, "carbon glucose");
  assert.equal(r[0].start, 4);
  assert.equal(searchSegments(segments, "photosynthesis oxygen").length, 1, "within 3 segments");
  assert.equal(searchSegments(segments, "morning पौधे").length, 0, "too far apart");
});

test("Hindi search works, including partial words", () => {
  assert.equal(searchSegments(segments, "प्रकाश").length, 2);
  assert.equal(searchSegments(segments, "संश्लेषण")[0].start, 12);
});

test("segments matching more words rank first", () => {
  const r = searchSegments(segments, "प्रकाश भोजन");
  assert.equal(r[0].start, 16);
});

test("empty query → no results", () => {
  assert.deepEqual(searchSegments(segments, "  "), []);
});

test("highlightParts marks the query words", () => {
  const parts = highlightParts("Today we study Photosynthesis.", "photosynthesis");
  assert.deepEqual(parts.filter((p) => p.hit).map((p) => p.text), ["Photosynthesis"]);
});

test("formatTime", () => {
  assert.equal(formatTime(5), "0:05");
  assert.equal(formatTime(125.7), "2:05");
  assert.equal(formatTime(3725), "1:02:05");
});
