import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import alignSlides from "../src/jobs/alignSlides.js";
import generateNotes, { buildSections } from "../src/jobs/generateNotes.js";

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "veda-jobs-"));
const segments = [
  { start: 0, end: 10, text: "Today we study photosynthesis, how green plants make their own food from light." },
  { start: 10, end: 20, text: "Chloroplasts contain chlorophyll, which absorbs the light energy plants need." },
  { start: 20, end: 30, text: "In the Calvin cycle carbon dioxide is fixed and turned into glucose for the plant." },
];

test("align_slides: OCRs each slide and returns a start time per slide", async () => {
  const ocrText = { 1: "Photosynthesis", 2: "Chloroplasts and chlorophyll", 3: "Calvin cycle" };
  const tools = {
    download: async (url, dest) => fs.writeFileSync(dest, url),
    toPng: async (input, output) => fs.copyFileSync(input, output),
    readSlideText: async (png) => ocrText[fs.readFileSync(png, "utf8").split("/").pop()],
  };
  const inputs = {
    slides: [1, 2, 3].map((n) => ({ slideNumber: n, slideUrl: `https://media/${n}` })),
    segments,
  };
  const { result } = await alignSlides({ inputs, workDir, tools });
  assert.deepEqual(result.slides.map((s) => s.startTime), [0, 10, 20]);
  assert.ok(result.ocrCharacters > 0);
});

test("align_slides: an unreadable slide doesn't fail the job", async () => {
  const tools = {
    download: async (url, dest) => fs.writeFileSync(dest, url),
    toPng: async () => { throw new Error("corrupt image"); },
    readSlideText: async () => "",
  };
  const inputs = { slides: [{ slideNumber: 1, slideUrl: "u1" }, { slideNumber: 2, slideUrl: "u2" }], segments };
  const { result } = await alignSlides({ inputs, workDir, tools });
  assert.equal(result.slides.length, 2);
  assert.ok(result.slides.every((s) => s.confidence === 0));
});

test("buildSections: one section per slide, or ~1500-word parts for video", () => {
  const bySlide = buildSections(segments, [{ slideNumber: 2, startTime: 10 }, { slideNumber: 1, startTime: 0 }]);
  assert.deepEqual(bySlide.map((s) => s.slideNumber), [1, 2]);
  assert.match(bySlide[1].text, /Chloroplasts.*Calvin/);
  const parts = buildSections(segments, null);
  assert.equal(parts.length, 1);
  assert.equal(parts[0].startTime, 0);
});

test("generate_notes: asks per section, then for a summary, in the lecture's language", async () => {
  const prompts = [];
  const tools = {
    chatJson: async ({ prompt, schema, isValid }) => {
      prompts.push(prompt);
      const out = schema.required.includes("points")
        ? { points: [`Point ${prompts.length}`] }
        : { summary: "Plants make food from light.", keyPoints: ["Light → glucose", "Chlorophyll absorbs light"] };
      assert.ok(isValid(out));
      return out;
    },
  };
  const inputs = {
    title: "Photosynthesis",
    lectureType: "audio",
    language: "hi",
    segments,
    slides: [{ slideNumber: 1, startTime: 0 }, { slideNumber: 2, startTime: 10 }, { slideNumber: 3, startTime: 20 }],
  };
  const { result } = await generateNotes({ inputs, config: { ollamaUrl: "x", ollamaModel: "qwen" }, tools });
  assert.equal(prompts.length, 4, "3 slides + 1 summary");
  assert.ok(prompts.every((p) => p.includes("Hindi")));
  assert.equal(result.summary, "Plants make food from light.");
  assert.deepEqual(result.sections.map((s) => s.points[0]), ["Point 1", "Point 2", "Point 3"]);
  assert.equal(result.model, "ollama qwen");
});

test("generate_notes: slides with (almost) no speech get no model call", async () => {
  let calls = 0;
  const tools = { chatJson: async ({ schema }) => (calls++, schema.required.includes("points") ? { points: ["x"] } : { summary: "s", keyPoints: [] }) };
  const inputs = {
    title: "T", lectureType: "audio", language: "en", segments,
    slides: [{ slideNumber: 1, startTime: 0 }, { slideNumber: 2, startTime: 100 }],
  };
  const { result } = await generateNotes({ inputs, config: {}, tools });
  assert.equal(calls, 2, "slide 1 + summary; slide 2 has no speech");
  assert.deepEqual(result.sections[1].points, []);
});
