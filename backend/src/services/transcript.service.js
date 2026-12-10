import AiJob from "../models/aiJob.model.js";
import Transcript from "../models/transcript.model.js";

// Transcript status for a list of lectures of one type:
//   ready (with version) | processing | failed | none
// Returns a Map keyed by lecture id string.
export const transcriptStatuses = async (lectureType, lectureIds) => {
  const ids = lectureIds.map(String);
  const [transcripts, jobs] = await Promise.all([
    Transcript.find({ lectureType, lectureId: { $in: ids } }).select("lectureId version").lean(),
    AiJob.find({ type: "transcribe", lectureType, lectureId: { $in: ids } })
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
  for (const t of transcripts) statuses.set(String(t.lectureId), { status: "ready", version: t.version });
  return statuses;
};

// Adds `transcript: { status, version? }` to plain lecture objects.
export const withTranscriptStatus = async (lectureType, lectures) => {
  const statuses = await transcriptStatuses(lectureType, lectures.map((l) => l._id));
  return lectures.map((l) => ({ ...l, transcript: statuses.get(String(l._id)) }));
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
