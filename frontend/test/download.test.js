import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MB,
  defaultOptionKey,
  downloadOptions,
  formatBytes,
  isFull,
  isSlowConnection,
  storedParts,
  upgradeSize,
} from "../src/lib/download.js";

const audio = {
  audioBytes: 11 * MB,
  slideBytes: 1.5 * MB,
  slides: [{}, {}, {}],
  transcript: { status: "ready", version: 1, words: 7000 },
  notes: { status: "ready", version: 1 },
};

test("audio lectures offer full, slides + text and text only, with sizes", () => {
  const options = downloadOptions("audio", audio);
  assert.deepEqual(options.map((o) => o.key), ["full", "slides", "text"]);
  const [full, slides, text] = options;
  assert.ok(full.bytes > 12 * MB && full.bytes < 13 * MB);
  assert.ok(slides.bytes > 1.5 * MB && slides.bytes < 2 * MB);
  assert.ok(text.bytes <= 100 * 1024, `text only ${text.bytes} bytes for ~1 h of speech`);
  assert.deepEqual(text.parts, { media: false, slides: false });
});

test("text only isn't offered before there is a transcript or visible notes", () => {
  const noText = { ...audio, transcript: { status: "processing" }, notes: { status: "ready", hidden: true } };
  assert.deepEqual(downloadOptions("audio", noText).map((o) => o.key), ["full", "slides"]);
});

test("video lectures offer full and text only", () => {
  const options = downloadOptions("video", { compressedSize: 40, transcript: { status: "ready", words: 100 }, notes: { status: "none" } });
  assert.deepEqual(options.map((o) => o.key), ["full", "text"]);
  assert.equal(options[0].approx, true, "text size is always an estimate");
});

test("unknown sizes are estimated or shown as unknown", () => {
  const old = { originalSize: 9, slides: [{}, {}], transcript: { status: "none" }, notes: { status: "none" } };
  const [full, slides] = downloadOptions("audio", old);
  assert.equal(full.approx, true);
  assert.equal(slides.bytes, 2 * 60 * 1024);
  assert.equal(downloadOptions("video", { transcript: { status: "none" } })[0].bytes, null);
  assert.equal(formatBytes(null), "?");
});

test("slow connections preselect text only", () => {
  const options = downloadOptions("audio", audio);
  assert.equal(isSlowConnection({ effectiveType: "2g" }), true);
  assert.equal(isSlowConnection({ effectiveType: "4g", saveData: true }), true);
  assert.equal(isSlowConnection({ effectiveType: "4g" }), false);
  assert.equal(isSlowConnection(undefined), false);
  assert.equal(defaultOptionKey(options, { effectiveType: "slow-2g" }), "text");
  assert.equal(defaultOptionKey(options, { effectiveType: "4g" }), "full");
  assert.equal(defaultOptionKey(options.filter((o) => o.key !== "text"), { effectiveType: "2g" }), "full");
});

test("stored parts: old records are full; upgrading downloads only what is missing", () => {
  assert.deepEqual(storedParts({ id: "x" }), { media: true, slides: true });
  assert.equal(storedParts(undefined), null);
  assert.equal(isFull("audio", { media: true, slides: false }), false);
  assert.equal(isFull("video", { media: true, slides: false }), true);
  assert.equal(upgradeSize("audio", audio, { media: false, slides: true }).bytes, 11 * MB);
  assert.equal(upgradeSize("audio", audio, { media: false, slides: false }).bytes, 12.5 * MB);
});

test("formatBytes", () => {
  assert.equal(formatBytes(60 * 1024, true), "~60 KB");
  assert.equal(formatBytes(1.5 * MB), "1.5 MB");
  assert.equal(formatBytes(11.4 * MB, true), "~11 MB");
  assert.equal(formatBytes(10), "1 KB");
});
