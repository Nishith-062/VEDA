// Queues AI-worker jobs for lectures uploaded before the worker existed. Safe to repeat:
// lectures that already have the result, or a waiting job, are skipped.
// Usage:
//   npm run ai:backfill                 # both of the below
//   npm run ai:backfill -- --transcode  # old audio lectures → Opus (≈5x smaller downloads)
//   npm run ai:backfill -- --transcribe # transcripts for lectures that have none
import { parseArgs, connect, disconnect } from "./_cli.js";
import AudioLecture from "../models/audioLecture.model.js";
import Lecture from "../models/videoLecture.model.js";
import Transcript from "../models/transcript.model.js";
import { enqueueJob } from "../services/aiJobs.service.js";

const args = parseArgs();
const doTranscode = args.transcode || !args.transcribe;
const doTranscribe = args.transcribe || !args.transcode;

try {
  await connect();

  if (doTranscode) {
    const old = await AudioLecture.find({ audioMime: { $not: /opus/ } }).select("_id").lean();
    for (const l of old) await enqueueJob("transcode_audio", "audio", l._id);
    console.log(`transcode_audio: ${old.length} audio lecture(s) queued`);
  }

  if (doTranscribe) {
    for (const [lectureType, Model] of [["audio", AudioLecture], ["video", Lecture]]) {
      const done = new Set(
        (await Transcript.find({ lectureType }).select("lectureId").lean()).map((t) => String(t.lectureId))
      );
      const missing = (await Model.find().select("_id").lean()).filter((l) => !done.has(String(l._id)));
      for (const l of missing) await enqueueJob("transcribe", lectureType, l._id, { language: "auto" });
      console.log(`transcribe: ${missing.length} ${lectureType} lecture(s) queued`);
    }
  }
  console.log("✅ Done. Jobs run when the AI worker is online.");
} catch (err) {
  console.error("❌ Failed:", err.message);
  process.exitCode = 1;
} finally {
  await disconnect();
}
