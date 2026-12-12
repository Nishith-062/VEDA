import { test } from "node:test";
import assert from "node:assert/strict";
import { alignSlides, tokenize } from "../src/lib/align.js";

// A lecture where the teacher talks about each slide's topic in order
const slides = [
  "Photosynthesis\nHow plants make food",
  "Chloroplasts\nChlorophyll absorbs light energy",
  "Light reactions\nWater is split, oxygen released, ATP produced",
  "Calvin cycle\nCarbon dioxide fixed into glucose",
];
const segments = [
  { start: 0, end: 6, text: "Good morning. Today we start photosynthesis." },
  { start: 6, end: 14, text: "Photosynthesis is how plants make their own food." },
  { start: 14, end: 22, text: "This happens inside chloroplasts." },
  { start: 22, end: 30, text: "Chloroplasts contain chlorophyll which absorbs light energy." },
  { start: 30, end: 38, text: "Now the light reactions." },
  { start: 38, end: 46, text: "Water is split and oxygen is released." },
  { start: 46, end: 54, text: "The light reactions also produce ATP." },
  { start: 54, end: 62, text: "Finally the Calvin cycle." },
  { start: 62, end: 70, text: "Carbon dioxide is fixed and turned into glucose." },
];

test("tokenize drops stopwords and punctuation, lightly stems English", () => {
  assert.deepEqual(tokenize("The Chloroplasts, and the light!"), ["chloroplast", "light"]);
  assert.deepEqual(tokenize("पौधे सूर्य के प्रकाश से"), ["पौधे", "सूर्य", "प्रकाश"]);
});

test("finds the moment each slide's topic starts", () => {
  const r = alignSlides(slides, segments);
  assert.deepEqual(r.map((s) => s.startTime), [0, 14, 30, 54]);
  assert.ok(r.every((s) => s.confidence > 0.5), JSON.stringify(r));
});

test("start times never go backwards, even if a topic is mentioned early", () => {
  const early = [{ start: 0, end: 5, text: "Later we will reach the Calvin cycle." }, ...segments.map((s) => ({ ...s, start: s.start + 5, end: s.end + 5 }))];
  const r = alignSlides(slides, early);
  for (let i = 1; i < r.length; i++) assert.ok(r[i].startTime >= r[i - 1].startTime, JSON.stringify(r));
  assert.equal(r[3].startTime, 59);
});

test("a slide with no readable text is placed between its neighbours with confidence 0", () => {
  const withDiagram = [slides[0], slides[1], "", slides[2], slides[3]];
  const r = alignSlides(withDiagram, segments);
  assert.equal(r[2].confidence, 0);
  assert.ok(r[2].startTime > r[1].startTime && r[2].startTime <= r[3].startTime, JSON.stringify(r));
  assert.equal(r[3].startTime, 30);
});

test("Hindi slides and speech align too", () => {
  const hiSlides = ["प्रकाश संश्लेषण\nपौधे भोजन बनाते हैं", "क्लोरोफिल\nप्रकाश ऊर्जा सोखता है"];
  const hiSegs = [
    { start: 0, end: 8, text: "आज हम प्रकाश संश्लेषण पढ़ेंगे। पौधे अपना भोजन बनाते हैं।" },
    { start: 8, end: 16, text: "पत्तियों में क्लोरोफिल होता है।" },
    { start: 16, end: 24, text: "क्लोरोफिल प्रकाश ऊर्जा सोखता है।" },
  ];
  assert.deepEqual(alignSlides(hiSlides, hiSegs).map((s) => s.startTime), [0, 8]);
});

test("no usable slide text → even spacing, all low confidence", () => {
  const r = alignSlides(["", "", ""], segments, { duration: 90 });
  assert.deepEqual(r.map((s) => s.startTime), [0, 30, 60]);
  assert.ok(r.every((s) => s.confidence === 0));
});

test("no transcript → even spacing", () => {
  assert.deepEqual(alignSlides(["a", "b"], [], { duration: 100 }).map((s) => s.startTime), [0, 50]);
});
