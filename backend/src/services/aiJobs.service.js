import AiJob from "../models/aiJob.model.js";
import AudioLecture from "../models/audioLecture.model.js";
import Lecture from "../models/videoLecture.model.js";
import Transcript from "../models/transcript.model.js";
import { SPEECH_AUDIO, uploadFileToCloudinary, removeFiles } from "./media.service.js";

// Job queue for the AI worker (docs/design.md §5.2). The backend never runs AI itself:
// it queues jobs, hands them to a worker that polls /api/worker, and stores the results.

export const JOB_TYPES = ["transcode_audio", "transcribe", "align_slides", "generate_notes"];
export const LEASE_MS = 10 * 60 * 1000; // a worker must heartbeat within this
export const MAX_ATTEMPTS = 3;
export const LANGUAGES = ["auto", "hi", "en"];

export const lectureModel = (lectureType) => (lectureType === "audio" ? AudioLecture : Lecture);

export class JobError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Adds a job unless the same job is already waiting or running for that lecture.
export const enqueueJob = async (type, lectureType, lectureId, params = {}) => {
  const existing = await AiJob.findOne({
    type,
    lectureType,
    lectureId,
    status: { $in: ["queued", "running"] },
  });
  if (existing) return existing;
  return AiJob.create({ type, lectureType, lectureId, params });
};

// Never lets queueing break the request that triggered it (e.g. an upload).
export const enqueueQuietly = async (...args) => {
  try {
    return await enqueueJob(...args);
  } catch (err) {
    console.error("Could not queue AI job:", err.message);
    return null;
  }
};

// What the worker needs to run a job, so it never has to query anything else.
// Returns null if the lecture no longer exists.
const buildInputs = async (job) => {
  const lecture = await lectureModel(job.lectureType).findById(job.lectureId).lean();
  if (!lecture) return null;
  const mediaUrl = job.lectureType === "audio" ? lecture.audio : lecture.url;

  switch (job.type) {
    case "transcribe":
      return { mediaUrl, language: job.params?.language || "auto" };
    case "transcode_audio":
      return { mediaUrl: lecture.audioOriginal || lecture.audio };
    default:
      return { mediaUrl };
  }
};

// Atomically hands the oldest suitable job to `workerId`. Jobs whose worker stopped
// heart-beating are handed out again, up to MAX_ATTEMPTS times in total.
export const claimJob = async (workerId, types) => {
  const now = new Date();

  // Jobs that ran out of attempts while their worker was silent become failed
  await AiJob.updateMany(
    { status: "running", lockedUntil: { $lt: now }, attempts: { $gte: MAX_ATTEMPTS } },
    { $set: { status: "failed", error: "Worker stopped responding", lockedBy: null, finishedAt: now } }
  );

  // A job for a deleted lecture is failed and the next one tried
  for (let tries = 0; tries < 5; tries++) {
    const job = await AiJob.findOneAndUpdate(
      {
        type: { $in: types },
        attempts: { $lt: MAX_ATTEMPTS },
        $or: [{ status: "queued" }, { status: "running", lockedUntil: { $lt: now } }],
      },
      {
        $set: { status: "running", lockedBy: workerId, lockedUntil: new Date(now.getTime() + LEASE_MS) },
        $inc: { attempts: 1 },
      },
      { sort: { createdAt: 1 }, new: true }
    );
    if (!job) return null;

    const inputs = await buildInputs(job);
    if (inputs) return { job, inputs };

    await AiJob.updateOne(
      { _id: job._id },
      { $set: { status: "failed", error: "Lecture no longer exists", lockedBy: null, finishedAt: new Date() } }
    );
  }
  return null;
};

// The job as long as `workerId` still holds its lease; otherwise a 409.
const ownedRunningJob = async (jobId, workerId) => {
  const job = await AiJob.findOne({ _id: jobId, status: "running", lockedBy: workerId });
  if (!job) throw new JobError(409, "This job is not running for this worker (lease lost or finished).");
  return job;
};

export const heartbeat = async (jobId, workerId) => {
  const { modifiedCount } = await AiJob.updateOne(
    { _id: jobId, status: "running", lockedBy: workerId },
    { $set: { lockedUntil: new Date(Date.now() + LEASE_MS) } }
  );
  if (!modifiedCount) throw new JobError(409, "Lease lost.");
};

// ---------- result handlers (one per job type) ----------

const MAX_SEGMENTS = 20000;
const MAX_SEGMENT_TEXT = 2000;

const saveTranscript = async (job, result) => {
  if (!Array.isArray(result?.segments) || result.segments.length > MAX_SEGMENTS)
    throw new JobError(400, "segments must be an array");

  const segments = [];
  for (const s of result.segments) {
    const start = Number(s?.start);
    const end = Number(s?.end);
    const text = typeof s?.text === "string" ? s.text.trim().slice(0, MAX_SEGMENT_TEXT) : "";
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start)
      throw new JobError(400, "each segment needs start <= end (seconds)");
    if (text) segments.push({ start, end, text });
  }

  const wordCount = segments.reduce((n, s) => n + s.text.split(/\s+/).filter(Boolean).length, 0);
  const fields = {
    language: String(result.language || "").slice(0, 10) || undefined,
    model: String(result.model || "").slice(0, 100) || undefined,
    segments,
    wordCount,
  };

  const existing = await Transcript.findOne({ lectureType: job.lectureType, lectureId: job.lectureId });
  if (existing) {
    Object.assign(existing, fields, { version: existing.version + 1 });
    await existing.save();
  } else {
    await Transcript.create({ lectureType: job.lectureType, lectureId: job.lectureId, ...fields });
  }
};

const saveTranscodedAudio = async (job, result, file) => {
  if (job.lectureType !== "audio") throw new JobError(400, "transcode_audio is for audio lectures");
  if (!file) throw new JobError(400, "the transcoded audio file is missing");

  try {
    const lecture = await AudioLecture.findById(job.lectureId);
    if (!lecture) throw new JobError(400, "Lecture no longer exists");
    if (lecture.audioMime?.includes("opus")) return; // already done (e.g. uploaded after Phase 2)

    const uploaded = await uploadFileToCloudinary(file.path, "veda/audio", "video");
    lecture.audioOriginal = lecture.audio;
    lecture.audio = uploaded.url;
    lecture.audioMime = SPEECH_AUDIO.mime;
    lecture.audioBytes = uploaded.bytes;
    await lecture.save();
  } finally {
    removeFiles(file.path);
  }
};

const RESULT_HANDLERS = {
  transcribe: saveTranscript,
  transcode_audio: saveTranscodedAudio,
};

// Jobs that should run once another finishes. Phase 4 adds align_slides / generate_notes.
const NEXT_JOBS = {};

export const completeJob = async (jobId, workerId, result, file) => {
  let job;
  try {
    job = await ownedRunningJob(jobId, workerId);
  } catch (err) {
    if (file) removeFiles(file.path);
    throw err;
  }

  const handler = RESULT_HANDLERS[job.type];
  try {
    if (!handler) throw new JobError(400, `No result handler for ${job.type}`);
    await handler(job, result, file);
  } catch (err) {
    // An invalid result won't get better on retry: fail the job now instead of waiting for the lease
    if (err instanceof JobError) {
      Object.assign(job, { status: "failed", lockedBy: null, error: err.message, finishedAt: new Date() });
      await job.save();
    }
    throw err;
  }

  job.status = "done";
  job.lockedBy = null;
  job.error = null;
  job.finishedAt = new Date();
  await job.save();

  for (const nextType of NEXT_JOBS[job.type] || []) {
    await enqueueQuietly(nextType, job.lectureType, job.lectureId, job.params);
  }
  return job;
};

export const failJob = async (jobId, workerId, error, retryable) => {
  const job = await ownedRunningJob(jobId, workerId);
  const retry = retryable && job.attempts < MAX_ATTEMPTS;
  job.status = retry ? "queued" : "failed";
  job.lockedBy = null;
  job.lockedUntil = null;
  job.error = String(error || "Unknown error").slice(0, 500);
  if (!retry) job.finishedAt = new Date();
  await job.save();
  return job;
};

// Teacher's "Retry": failed jobs of this lecture go back in the queue with fresh attempts.
// If the lecture never had a transcription job (e.g. uploaded before Phase 3), one is queued.
export const retryLectureJobs = async (lectureType, lectureId) => {
  const { modifiedCount } = await AiJob.updateMany(
    { lectureType, lectureId, status: "failed" },
    { $set: { status: "queued", attempts: 0, error: null, finishedAt: null } }
  );
  if (!modifiedCount && !(await Transcript.exists({ lectureType, lectureId }))) {
    await enqueueJob("transcribe", lectureType, lectureId, { language: "auto" });
  }
};
