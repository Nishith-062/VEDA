import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWhisperJson } from "../src/tools/whisper.js";

// Shape of whisper.cpp's --output-json (checked against whisper-cli b5454)
const sample = {
  model: { type: "base", multilingual: true },
  params: { model: "ggml-base.bin", language: "auto" },
  result: { language: "hi" },
  transcription: [
    { offsets: { from: 0, to: 3920 }, text: " नमस्ते, आज हम प्रकाश संश्लेषण पढ़ेंगे।" },
    { offsets: { from: 3920, to: 5000 }, text: " [BLANK_AUDIO]" },
    { offsets: { from: 5000, to: 9680 }, text: " Plants make glucose." },
  ],
};

test("converts offsets (ms) to seconds, trims text, keeps the detected language", () => {
  const r = parseWhisperJson(sample);
  assert.equal(r.language, "hi");
  assert.equal(r.model, "whisper.cpp base");
  assert.deepEqual(r.segments[0], { start: 0, end: 3.92, text: "नमस्ते, आज हम प्रकाश संश्लेषण पढ़ेंगे।" });
});

test("drops silence markers", () => {
  const r = parseWhisperJson(sample);
  assert.equal(r.segments.length, 2);
  assert.equal(r.segments[1].text, "Plants make glucose.");
});

test("handles an empty transcription", () => {
  assert.deepEqual(parseWhisperJson({ transcription: [] }).segments, []);
});
