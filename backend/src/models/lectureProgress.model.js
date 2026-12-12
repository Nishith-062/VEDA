import mongoose from "mongoose";

// C6 — how much of a lecture a student has heard (docs/design-learning-loop.md).
// `heard` is a bitmap with one bit per 10-second bucket of the lecture.
const lectureProgressSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    lectureType: { type: String, enum: ["audio", "video"], required: true },
    lectureId: { type: mongoose.Schema.Types.ObjectId, required: true },
    duration: { type: Number, default: 0 }, // seconds
    heard: { type: Buffer, default: () => Buffer.alloc(0) },
    heardSeconds: { type: Number, default: 0 },
    lastPosition: { type: Number, default: 0 },
    positionAt: { type: Date, default: null }, // client time of lastPosition
    completedAt: { type: Date, default: null },
    completedVia: { type: String, enum: ["listen", "text", null], default: null },
    rev: { type: Number, default: 0 }, // optimistic concurrency for merges
  },
  { timestamps: true }
);

lectureProgressSchema.index({ userId: 1, lectureType: 1, lectureId: 1 }, { unique: true });
lectureProgressSchema.index({ courseId: 1, lectureId: 1 });

const LectureProgress = mongoose.model("LectureProgress", lectureProgressSchema, "lecture_progress");
export default LectureProgress;
