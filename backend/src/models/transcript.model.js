import mongoose from "mongoose";

// Timestamped lecture transcript produced by the AI worker (whisper.cpp). See docs/design.md (A1).
const segmentSchema = new mongoose.Schema(
  {
    start: { type: Number, required: true }, // seconds
    end: { type: Number, required: true },
    text: { type: String, required: true },
  },
  { _id: false }
);

const transcriptSchema = new mongoose.Schema(
  {
    lectureType: { type: String, enum: ["audio", "video"], required: true },
    lectureId: { type: mongoose.Schema.Types.ObjectId, required: true },
    language: { type: String },
    model: { type: String },
    version: { type: Number, default: 1 }, // bumps on regeneration; part of the cache URL
    segments: [segmentSchema],
    wordCount: { type: Number },
  },
  { timestamps: true }
);

transcriptSchema.index({ lectureType: 1, lectureId: 1 }, { unique: true });

const Transcript = mongoose.model("Transcript", transcriptSchema);
export default Transcript;
