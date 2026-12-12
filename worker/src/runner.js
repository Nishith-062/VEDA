import fs from "node:fs";
import path from "node:path";
import transcribe from "./jobs/transcribe.js";
import transcodeAudio from "./jobs/transcodeAudio.js";
import alignSlides from "./jobs/alignSlides.js";
import generateNotes from "./jobs/generateNotes.js";
import generateQuiz from "./jobs/generateQuiz.js";
import { download } from "./tools/download.js";
import { toWhisperWav, toSpeechOpus, toPng } from "./tools/ffmpeg.js";
import { transcribeWav } from "./tools/whisper.js";
import { readSlideText } from "./tools/ocr.js";
import { chatJson } from "./tools/ollama.js";

export const JOBS = {
  transcribe,
  transcode_audio: transcodeAudio,
  align_slides: alignSlides,
  generate_notes: generateNotes,
  generate_quiz: generateQuiz,
};

export const realTools = { download, toWhisperWav, toSpeechOpus, toPng, transcribeWav, readSlideText, chatJson };

// Claims one job and runs it to the end. Returns false when the queue had nothing for us.
// While the job runs, a heartbeat keeps its lease; if the backend says the lease is lost,
// the job is aborted (the backend has given it to another worker).
export const runOneJob = async ({ api, config, tools = realTools, log = console.log, stopSignal }) => {
  const claimed = await api.claim(config.jobTypes);
  if (!claimed) return false;
  const { job, inputs } = claimed;
  const started = Date.now();
  log(`▶ ${job.type} for ${job.lectureType} lecture ${job.lectureId} (attempt ${job.attempts})`);

  const controller = new AbortController();
  const onStop = () => controller.abort(new Error("Worker is shutting down"));
  stopSignal?.addEventListener("abort", onStop);
  let leaseLost = false;
  const beat = setInterval(async () => {
    try {
      await api.heartbeat(job.id);
    } catch (err) {
      if (err.status === 409) {
        leaseLost = true;
        controller.abort(new Error("Lease lost"));
      }
    }
  }, config.heartbeatMs);

  const workDir = path.join(config.tmpDir, String(job.id));
  fs.mkdirSync(workDir, { recursive: true });

  try {
    const run = JOBS[job.type];
    if (!run) {
      await api.fail(job.id, `This worker can't run ${job.type}`, false);
      return true;
    }
    const { result, filePath } = await run({ job, inputs, workDir, config, tools, signal: controller.signal });
    await api.complete(job.id, result, filePath);
    log(`✔ ${job.type} done in ${Math.round((Date.now() - started) / 1000)}s`);
  } catch (err) {
    if (leaseLost) {
      log(`✖ ${job.type}: lease lost, dropped`);
    } else {
      log(`✖ ${job.type} failed: ${err.message}`);
      await api.fail(job.id, err.message, true).catch((e) => log(`  (could not report failure: ${e.message})`));
    }
  } finally {
    clearInterval(beat);
    stopSignal?.removeEventListener("abort", onStop);
    fs.rmSync(workDir, { recursive: true, force: true });
  }
  return true;
};
