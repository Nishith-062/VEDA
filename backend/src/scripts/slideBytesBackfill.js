// Fills in `slideBytes` for audio lectures uploaded before it was recorded, so students see
// accurate sizes in the download menu (L2). Safe to repeat: only lectures without it are read.
// Usage: npm run backfill:slide-bytes
import { connect, disconnect } from "./_cli.js";
import AudioLecture from "../models/audioLecture.model.js";
import { measureSlideBytes } from "../services/slideBytes.service.js";

try {
  await connect();
  const lectures = await AudioLecture.find({ slideBytes: { $exists: false } }).select("slides").lean();
  let filled = 0;
  for (const lecture of lectures) {
    const bytes = await measureSlideBytes(lecture.slides);
    if (bytes == null) continue; // a slide is missing or its size unknown: keep the estimate
    await AudioLecture.updateOne({ _id: lecture._id }, { $set: { slideBytes: bytes } });
    filled++;
  }
  console.log(`✅ slideBytes filled for ${filled} of ${lectures.length} lecture(s).`);
} catch (err) {
  console.error("❌ Failed:", err.message);
  process.exitCode = 1;
} finally {
  await disconnect();
}
