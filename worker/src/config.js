import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Reads worker/.env (if present) into process.env without overriding real env vars.
const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const list = (v, fallback) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : fallback);

export const loadConfig = (env = process.env) => {
  const config = {
    backendUrl: (env.BACKEND_URL || "").replace(/\/$/, ""),
    workerToken: env.WORKER_TOKEN || "",
    workerId: env.WORKER_ID || os.hostname(),
    jobTypes: list(env.JOB_TYPES, ["transcribe", "transcode_audio"]),
    whisperBin: env.WHISPER_BIN || "",
    whisperModel: env.WHISPER_MODEL || "",
    whisperThreads: Number(env.WHISPER_THREADS) || Math.min(8, os.cpus().length || 4),
    ffmpegPath: env.FFMPEG_PATH || "",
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
  return { config, problems };
};
