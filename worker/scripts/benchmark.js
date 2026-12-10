// Times whisper.cpp on real lectures and saves the transcripts for a human to check.
// Usage: node scripts/benchmark.js <audio/video files...>
// Uses WHISPER_BIN / WHISPER_MODEL / WHISPER_THREADS from .env. Optional: --language hi|en|auto
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "../src/config.js";
import { toWhisperWav } from "../src/tools/ffmpeg.js";
import { transcribeWav } from "../src/tools/whisper.js";
import { formatTime } from "./format.js";

const args = process.argv.slice(2);
const langIdx = args.indexOf("--language");
const language = langIdx >= 0 ? args.splice(langIdx, 2)[1] : "auto";
const files = args;
if (!files.length) {
  console.error("Usage: node scripts/benchmark.js <files...> [--language hi|en|auto]");
  process.exit(1);
}

const { config, problems } = loadConfig({ ...process.env, BACKEND_URL: "x", WORKER_TOKEN: "x" });
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

const outDir = path.resolve("benchmark-out");
fs.mkdirSync(outDir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "veda-bench-"));
const rows = [];

for (const file of files) {
  const wav = path.join(tmp, "audio.wav");
  await toWhisperWav(file, wav);
  const seconds = (fs.statSync(wav).size - 44) / 32000; // 16 kHz × 16-bit mono
  const started = Date.now();
  const result = await transcribeWav(wav, {
    bin: config.whisperBin,
    model: config.whisperModel,
    threads: config.whisperThreads,
    language,
  });
  const took = (Date.now() - started) / 1000;
  const out = path.join(outDir, `${path.basename(file)}.txt`);
  fs.writeFileSync(out, result.segments.map((s) => `[${formatTime(s.start)}] ${s.text}`).join("\n") + "\n");
  rows.push({
    file: path.basename(file),
    length: formatTime(seconds),
    "took (s)": Math.round(took),
    "real-time factor": (took / seconds).toFixed(2),
    language: result.language,
    words: result.segments.reduce((n, s) => n + s.text.split(/\s+/).length, 0),
  });
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nModel: ${path.basename(config.whisperModel)} · threads: ${config.whisperThreads} · CPU: ${os.cpus()[0]?.model}\n`);
console.table(rows);
console.log(`Real-time factor < 1 means faster than real time. Transcripts: ${outDir}`);
