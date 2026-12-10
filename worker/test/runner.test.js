import { test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { runOneJob } from "../src/runner.js";

const config = {
  jobTypes: ["transcribe", "transcode_audio"],
  whisperBin: "whisper",
  whisperModel: "model.bin",
  whisperThreads: 2,
  heartbeatMs: 20,
  tmpDir: fs.mkdtempSync(path.join(os.tmpdir(), "veda-worker-test-")),
};

// Records calls; claim() hands out the given job once
const fakeApi = (claimed) => {
  const calls = [];
  let given = false;
  return {
    calls,
    claim: async () => (given ? null : ((given = true), claimed)),
    heartbeat: async (id) => calls.push(["heartbeat", id]),
    complete: async (id, result, filePath) => calls.push(["complete", id, result, filePath && fs.existsSync(filePath)]),
    fail: async (id, error, retryable) => calls.push(["fail", id, error, retryable]),
  };
};

const fakeTools = (overrides = {}) => ({
  download: async (url, dest) => fs.writeFileSync(dest, "media"),
  toWhisperWav: async (input, output) => fs.writeFileSync(output, "wav"),
  toSpeechOpus: async (input, output) => fs.writeFileSync(output, "opus"),
  transcribeWav: async (wav, opts) => ({ language: opts.language, model: "fake", segments: [{ start: 0, end: 1, text: "hi" }] }),
  ...overrides,
});

const job = (type) => ({ job: { id: `job-${type}`, type, lectureType: "audio", lectureId: "L1", attempts: 1 }, inputs: { mediaUrl: "https://x/y", language: "en" } });
const quiet = () => {};

test("returns false when there is no work", async () => {
  assert.equal(await runOneJob({ api: fakeApi(null), config, tools: fakeTools(), log: quiet }), false);
});

test("transcribe: completes with the transcript and cleans up its temp folder", async () => {
  const api = fakeApi(job("transcribe"));
  assert.equal(await runOneJob({ api, config, tools: fakeTools(), log: quiet }), true);
  const done = api.calls.find((c) => c[0] === "complete");
  assert.equal(done[2].language, "en");
  assert.equal(done[2].segments[0].text, "hi");
  assert.equal(fs.existsSync(path.join(config.tmpDir, "job-transcribe")), false);
});

test("transcode_audio: uploads the Opus file", async () => {
  const api = fakeApi(job("transcode_audio"));
  await runOneJob({ api, config, tools: fakeTools(), log: quiet });
  const done = api.calls.find((c) => c[0] === "complete");
  assert.equal(done[3], true, "file existed when uploaded");
});

test("a tool error reports a retryable failure", async () => {
  const api = fakeApi(job("transcribe"));
  const tools = fakeTools({ transcribeWav: async () => { throw new Error("whisper crashed"); } });
  await runOneJob({ api, config, tools, log: quiet });
  assert.deepEqual(api.calls.find((c) => c[0] === "fail"), ["fail", "job-transcribe", "whisper crashed", true]);
});

test("sends heartbeats while a long job runs; a lost lease aborts it without reporting", async () => {
  const api = fakeApi(job("transcribe"));
  api.heartbeat = async (id) => {
    api.calls.push(["heartbeat", id]);
    const err = new Error("lease lost");
    err.status = 409;
    throw err;
  };
  const tools = fakeTools({
    transcribeWav: (wav, { signal }) =>
      new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
  });
  await runOneJob({ api, config, tools, log: quiet });
  assert.ok(api.calls.some((c) => c[0] === "heartbeat"));
  assert.equal(api.calls.some((c) => c[0] === "fail" || c[0] === "complete"), false);
});

test("an unknown job type is failed permanently", async () => {
  const api = fakeApi(job("generate_notes"));
  await runOneJob({ api, config: { ...config, jobTypes: ["generate_notes"] }, tools: fakeTools(), log: quiet });
  assert.equal(api.calls.find((c) => c[0] === "fail")[3], false);
});
