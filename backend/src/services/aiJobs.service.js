import AiJob from "../models/aiJob.model.js";
import AudioLecture from "../models/audioLecture.model.js";
import Lecture from "../models/videoLecture.model.js";
import Transcript from "../models/transcript.model.js";
import LectureNotes from "../models/lectureNotes.model.js";
import Quiz from "../models/quiz.model.js";
import { LIMITS, buildQuizSections, normalizeQuestion, questionErrors } from "./quiz.service.js";
import { SPEECH_AUDIO, uploadFileToCloudinary, removeFiles } from "./media.service.js";
import { sendPushToUser } from "./push.service.js";

// Job queue for the AI worker (docs/design.md §5.2). The backend never runs AI itself:
// it queues jobs, hands them to a worker that polls /api/worker, and stores the results.

export const JOB_TYPES = ["transcode_audio", "transcribe", "align_slides", "generate_notes", "generate_quiz"];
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
// Returns { error } when the job can't run (lecture deleted, no transcript yet...).
const buildInputs = async (job) => {
  const lecture = await lectureModel(job.lectureType).findById(job.lectureId).lean();
  if (!lecture) return { error: "Lecture no longer exists" };
  const mediaUrl = job.lectureType === "audio" ? lecture.audio : lecture.url;
  const language = job.params?.language || lecture.language || "auto";

  const needTranscript = async () => {
    const t = await Transcript.findOne({ lectureType: job.lectureType, lectureId: job.lectureId }).lean();
    return t?.segments?.length ? t : null;
  };

  switch (job.type) {
    case "transcribe":
      return { mediaUrl, language };
    case "transcode_audio":
      return { mediaUrl: lecture.audioOriginal || lecture.audio };
    case "align_slides": {
      const transcript = await needTranscript();
      if (!transcript) return { error: "No transcript to align slides with" };
      return {
        language: transcript.language || language,
        slides: (lecture.slides || []).map((s) => ({ slideNumber: s.slideNumber, slideUrl: s.slideUrl })),
        segments: transcript.segments,
      };
    }
    case "generate_notes": {
      const transcript = await needTranscript();
      if (!transcript) return { error: "No transcript to make notes from" };
      return {
        title: lecture.title,
        lectureType: job.lectureType,
        language: transcript.language || language,
        segments: transcript.segments,
        slides: (lecture.slides || []).map((s) => ({ slideNumber: s.slideNumber, startTime: s.startTime })),
      };
    }
    case "generate_quiz": {
      const transcript = await needTranscript();
      if (!transcript) return { error: "No transcript to make a quiz from" };
      const notes = await LectureNotes.findOne({ lectureType: job.lectureType, lectureId: job.lectureId })
        .select("sections")
        .lean();
      return {
        title: lecture.title,
        language: transcript.language || language,
        sections: buildQuizSections({
          segments: transcript.segments,
          notesSections: notes?.sections || [],
          slides: lecture.slides || [],
        }),
      };
    }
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
    if (!inputs.error) return { job, inputs };

    await AiJob.updateOne(
      { _id: job._id },
      { $set: { status: "failed", error: inputs.error, lockedBy: null, finishedAt: new Date() } }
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

// A4: the worker's suggested start time per slide. A lecture waiting for timings moves to
// "review" for the teacher; a lecture the teacher already published only stores the suggestions.
const saveSlideTiming = async (job, result) => {
  if (job.lectureType !== "audio") throw new JobError(400, "align_slides is for audio lectures");
  if (!Array.isArray(result?.slides)) throw new JobError(400, "slides must be an array");

  const lecture = await AudioLecture.findById(job.lectureId);
  if (!lecture) throw new JobError(400, "Lecture no longer exists");

  const bySlide = new Map();
  for (const s of result.slides) {
    const start = Number(s?.startTime);
    const confidence = Number(s?.confidence);
    if (!Number.isFinite(start) || start < 0) throw new JobError(400, "startTime must be a number >= 0");
    bySlide.set(Number(s.slideNumber), { start, confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0 });
  }

  const waiting = lecture.status === "processing";
  for (const slide of lecture.slides) {
    const suggestion = bySlide.get(slide.slideNumber);
    if (!suggestion) continue;
    slide.suggestedStartTime = suggestion.start;
    slide.confidence = suggestion.confidence;
    if (waiting) slide.startTime = suggestion.start;
  }
  if (waiting) lecture.status = "review";
  await lecture.save();

  if (waiting) {
    await sendPushToUser(lecture.faculty_id, {
      title: "Slide timings ready to review",
      body: `"${lecture.title}" is ready. Check the slide timings and publish it.`,
    });
  }
};

const MAX_TEXT = 500;
const cleanPoints = (list, max) =>
  (Array.isArray(list) ? list : [])
    .filter((p) => typeof p === "string" && p.trim())
    .slice(0, max)
    .map((p) => p.trim().slice(0, MAX_TEXT));

// A2: AI notes. Notes the teacher has edited are never overwritten.
const saveNotes = async (job, result) => {
  if (typeof result?.summary !== "string" || !result.summary.trim())
    throw new JobError(400, "summary is required");

  const fields = {
    language: String(result.language || "").slice(0, 10) || undefined,
    model: String(result.model || "").slice(0, 100) || undefined,
    summary: result.summary.trim().slice(0, 3000),
    keyPoints: cleanPoints(result.keyPoints, 12),
    sections: (Array.isArray(result.sections) ? result.sections : []).slice(0, 300).map((s) => ({
      slideNumber: Number.isFinite(Number(s?.slideNumber)) ? Number(s.slideNumber) : undefined,
      startTime: Number.isFinite(Number(s?.startTime)) ? Number(s.startTime) : undefined,
      points: cleanPoints(s?.points, 8),
    })),
  };

  const existing = await LectureNotes.findOne({ lectureType: job.lectureType, lectureId: job.lectureId });
  if (existing?.editedByTeacher) return;
  if (existing) {
    Object.assign(existing, fields, { version: existing.version + 1 });
    await existing.save();
  } else {
    await LectureNotes.create({ lectureType: job.lectureType, lectureId: job.lectureId, ...fields });
  }
};

// A5: an AI quiz draft. Questions that break the rules are dropped. An automatic draft
// (after notes) never replaces a quiz the teacher already has; "Make a new draft"
// (params.replace) replaces the draft but never the published version.
const saveQuiz = async (job, result) => {
  if (!Array.isArray(result?.questions)) throw new JobError(400, "questions must be an array");
  const questions = result.questions
    .slice(0, LIMITS.aiQuestions)
    .map((q) => normalizeQuestion(q, "ai"))
    .filter((q) => !questionErrors(q).length);
  if (!questions.length) throw new JobError(400, "No usable questions could be made from this lecture");

  const lecture = await lectureModel(job.lectureType)
    .findById(job.lectureId)
    .select("title faculty_id course_id")
    .lean();
  if (!lecture) throw new JobError(400, "Lecture no longer exists");

  const existing = await Quiz.findOne({ lectureType: job.lectureType, lectureId: job.lectureId });
  if (existing?.draft.length && !job.params?.replace) return;

  const fields = {
    courseId: lecture.course_id,
    draft: questions,
    draftChanged: true,
    editedByTeacher: false,
    model: String(result.model || "").slice(0, 100) || undefined,
  };
  if (existing) {
    Object.assign(existing, fields);
    await existing.save();
  } else {
    await Quiz.create({ lectureType: job.lectureType, lectureId: job.lectureId, ...fields });
  }

  await sendPushToUser(lecture.faculty_id, {
    title: "Practice quiz ready to review",
    body: `${questions.length} questions for "${lecture.title}". Check them and publish the quiz.`,
  });
};

const RESULT_HANDLERS = {
  transcribe: saveTranscript,
  transcode_audio: saveTranscodedAudio,
  align_slides: saveSlideTiming,
  generate_notes: saveNotes,
  generate_quiz: saveQuiz,
};

// What to run once a job finishes:
//   transcribe → align_slides (audio lecture waiting for timings) or generate_notes
//   align_slides → nothing yet: notes are made when the teacher publishes (timings final)
//   generate_notes → generate_quiz, unless the lecture already has a quiz
const nextJobs = async (job) => {
  if (job.type === "generate_notes") {
    return (await Quiz.exists({ lectureType: job.lectureType, lectureId: job.lectureId })) ? [] : ["generate_quiz"];
  }
  if (job.type !== "transcribe") return [];
  if (job.lectureType === "audio") {
    const lecture = await AudioLecture.findById(job.lectureId).select("status").lean();
    if (lecture?.status === "processing") return ["align_slides"];
  }
  return ["generate_notes"];
};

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

  for (const nextType of await nextJobs(job)) {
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
// With nothing failed, the next missing step is queued: a transcript (lectures from before
// Phase 3), else notes, else a quiz draft.
export const retryLectureJobs = async (lectureType, lectureId) => {
  const { modifiedCount } = await AiJob.updateMany(
    { lectureType, lectureId, status: "failed" },
    { $set: { status: "queued", attempts: 0, error: null, finishedAt: null } }
  );
  if (modifiedCount) return;
  if (!(await Transcript.exists({ lectureType, lectureId }))) {
    await enqueueJob("transcribe", lectureType, lectureId, { language: "auto" });
  } else if (!(await LectureNotes.exists({ lectureType, lectureId }))) {
    await enqueueJob("generate_notes", lectureType, lectureId);
  } else if (!(await Quiz.exists({ lectureType, lectureId }))) {
    await enqueueJob("generate_quiz", lectureType, lectureId);
  }
};
