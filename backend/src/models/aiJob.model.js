import mongoose from "mongoose";

// Background work for the AI worker (see docs/design.md §5.2).
const aiJobSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["transcode_audio", "transcribe", "align_slides", "generate_notes", "generate_quiz"],
      required: true,
    },
    status: {
      type: String,
      enum: ["queued", "running", "done", "failed"],
      default: "queued",
    },
    lectureType: { type: String, enum: ["audio", "video"], required: true },
    lectureId: { type: mongoose.Schema.Types.ObjectId, required: true },
    params: { type: Object, default: {} },
    attempts: { type: Number, default: 0 },
    lockedBy: { type: String, default: null },
    lockedUntil: { type: Date, default: null },
    error: { type: String, default: null },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

aiJobSchema.index({ status: 1, type: 1, createdAt: 1 });
aiJobSchema.index({ lectureId: 1, type: 1 });

const AiJob = mongoose.model("AiJob", aiJobSchema, "ai_jobs");
export default AiJob;
