import AiJob from "../models/aiJob.model.js";
import Transcript from "../models/transcript.model.js";
import LectureNotes from "../models/lectureNotes.model.js";

// Status of one kind of AI result for a list of lectures of one type:
//   ready (with version, and the transcript's word count for download estimates)
//   | processing | failed (with error) | none
const statusesFor = async ({ Model, jobType, lectureType, ids, extra = "" }) => {
  const [results, jobs] = await Promise.all([
    Model.find({ lectureType, lectureId: { $in: ids } }).select(`lectureId version ${extra}`).lean(),
    AiJob.find({ type: jobType, lectureType, lectureId: { $in: ids } })
      .select("lectureId status error")
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  const statuses = new Map(ids.map((id) => [id, { status: "none" }]));
  for (const job of jobs) {
    // Later jobs overwrite earlier ones (sorted oldest first)
    const status = job.status === "failed" ? "failed" : job.status === "done" ? "none" : "processing";
    statuses.set(String(job.lectureId), { status, ...(status === "failed" ? { error: job.error } : {}) });
  }
  for (const r of results) {
    statuses.set(String(r.lectureId), {
      status: "ready",
      version: r.version,
      ...(r.hidden ? { hidden: true } : {}),
      ...(r.wordCount != null ? { words: r.wordCount } : {}),
    });
  }
  return statuses;
};

// Adds `transcript` and `notes` statuses to plain lecture objects:
//   { ..., transcript: { status, version?, words? }, notes: { status, version?, hidden? } }
export const withAiStatus = async (lectureType, lectures) => {
  const ids = lectures.map((l) => String(l._id));
  const [transcripts, notes] = await Promise.all([
    statusesFor({ Model: Transcript, jobType: "transcribe", lectureType, ids, extra: "wordCount" }),
    statusesFor({ Model: LectureNotes, jobType: "generate_notes", lectureType, ids, extra: "hidden" }),
  ]);
  return lectures.map((l) => ({
    ...l,
    transcript: transcripts.get(String(l._id)),
    notes: notes.get(String(l._id)),
  }));
};


// Transcript segments as WebVTT captions.
export const toVtt = (segments) => {
  const ts = (sec) => {
    const ms = Math.round(sec * 1000);
    const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
    const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0");
    const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
    return `${h}:${m}:${s}.${String(ms % 1000).padStart(3, "0")}`;
  };
  const cues = segments.map((s, i) => `${i + 1}\n${ts(s.start)} --> ${ts(s.end)}\n${s.text.replace(/-->/g, "→")}`);
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
};
