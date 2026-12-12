import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Reads worker/.env (if present) into process.env without overriding real env vars.
const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

// Jobs that need a language model in Ollama
export const LLM_JOBS = ["generate_notes", "generate_quiz"];

const list = (v, fallback) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : fallback);

export const loadConfig = (env = process.env) => {
  const config = {
    backendUrl: (env.BACKEND_URL || "").replace(/\/$/, ""),
    workerToken: env.WORKER_TOKEN || "",
    workerId: env.WORKER_ID || os.hostname(),
    jobTypes: list(env.JOB_TYPES, ["transcribe", "transcode_audio", "align_slides", "generate_notes", "generate_quiz"]),
    whisperBin: env.WHISPER_BIN || "",
    whisperModel: env.WHISPER_MODEL || "",
    whisperThreads: Number(env.WHISPER_THREADS) || Math.min(8, os.cpus().length || 4),
    ffmpegPath: env.FFMPEG_PATH || "",
    ollamaUrl: (env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, ""),
    ollamaModel: env.OLLAMA_MODEL || "",
    pollMs: (Number(env.POLL_SECONDS) || 30) * 1000,
    maxIdleMs: 5 * 60 * 1000,
    heartbeatMs: 2 * 60 * 1000,
    tmpDir: path.resolve(env.WORKER_TMP || path.join(os.tmpdir(), "veda-worker")),
  };

  const problems = [];
  if (!config.backendUrl) problems.push("BACKEND_URL is not set");
  if (!config.workerToken) problems.push("WORKER_TOKEN is not set");
  if (config.jobTypes.includes("transcribe")) {
    if (!config.whisperBin || !fs.existsSync(config.whisperBin)) problems.push(`WHISPER_BIN not found: "${config.whisperBin}"`);
    if (!config.whisperModel || !fs.existsSync(config.whisperModel)) problems.push(`WHISPER_MODEL not found: "${config.whisperModel}"`);
  }
  const llmJobs = config.jobTypes.filter((t) => LLM_JOBS.includes(t));
  if (llmJobs.length && !config.ollamaModel) {
    problems.push(`OLLAMA_MODEL is not set (needed for ${llmJobs.join(" and ")}; or remove them from JOB_TYPES)`);
  }
  return { config, problems };
};
