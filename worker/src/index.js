import { loadConfig, LLM_JOBS } from "./config.js";
import { createApi } from "./api.js";
import { runOneJob } from "./runner.js";
import { pingOllama } from "./tools/ollama.js";
import { closeOcr } from "./tools/ocr.js";

// VEDA AI worker. Polls the backend for jobs and runs them with local, free tools.
//   npm start         keep running (Ctrl+C to stop)
//   npm run once      process everything queued, then exit (good for Colab or a scheduled task)

const once = process.argv.includes("--once");
const { config, problems } = loadConfig();
if (problems.length) {
  console.error("Worker is not configured:\n  - " + problems.join("\n  - ") + "\nSee worker/README.md.");
  process.exit(1);
}

// Notes and quizzes need a running Ollama with the model pulled; without it, skip them this run
if (config.jobTypes.some((t) => LLM_JOBS.includes(t))) {
  const models = await pingOllama(config.ollamaUrl);
  const wanted = config.ollamaModel.includes(":") ? config.ollamaModel : `${config.ollamaModel}:latest`;
  if (!models) {
    console.warn(`⚠ Ollama is not reachable at ${config.ollamaUrl}: skipping notes and quiz jobs this run.`);
    config.jobTypes = config.jobTypes.filter((t) => !LLM_JOBS.includes(t));
  } else if (!models.includes(wanted)) {
    console.warn(`⚠ Ollama has no model "${config.ollamaModel}" (run: ollama pull ${config.ollamaModel}): skipping notes and quiz jobs.`);
    config.jobTypes = config.jobTypes.filter((t) => !LLM_JOBS.includes(t));
  }
}

if (!config.jobTypes.length) {
  console.error("No job types left to run (see warnings above).");
  process.exit(1);
}

const api = createApi(config);
const stop = new AbortController();
const sleep = (ms) =>
  new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    stop.signal.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
  });

process.on("SIGINT", () => {
  if (stop.signal.aborted) process.exit(1);
  console.log("\nStopping after the current step… (Ctrl+C again to force)");
  stop.abort();
});

console.log(`VEDA worker "${config.workerId}" → ${config.backendUrl}  [${config.jobTypes.join(", ")}]${once ? "  (once)" : ""}`);

let idleMs = config.pollMs;
let errorsInARow = 0;
while (!stop.signal.aborted) {
  try {
    const didWork = await runOneJob({ api, config, stopSignal: stop.signal });
    errorsInARow = 0;
    if (didWork) {
      idleMs = config.pollMs;
      continue;
    }
    if (once) break;
    await sleep(idleMs);
    idleMs = Math.min(idleMs * 2, config.maxIdleMs); // back off while the queue is empty
  } catch (err) {
    // Backend asleep / offline: wait and try again
    errorsInARow++;
    console.log(`Backend not reachable (${err.message}); retrying in ${Math.round(idleMs / 1000)}s`);
    if (err.status === 401) {
      console.error("WORKER_TOKEN was rejected: check it matches the backend's WORKER_TOKEN.");
      process.exitCode = 1;
      break;
    }
    if (once && errorsInARow >= 3) {
      process.exitCode = 1;
      break;
    }
    await sleep(idleMs);
    idleMs = Math.min(idleMs * 2, config.maxIdleMs);
  }
}
await closeOcr();
console.log("Worker stopped.");
