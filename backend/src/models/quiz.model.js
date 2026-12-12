import mongoose from "mongoose";

// A5 — practice quiz of a lecture (docs/design-learning-loop.md). One per lecture.
// The teacher edits `draft`; students only ever see `published`, after the teacher approves it.

export const questionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true }, // short id, stable across edits
    text: { type: String, required: true },
    options: [{ type: String }], // exactly 4
    answer: { type: Number, required: true }, // 0-3
    explanation: { type: String, default: "" },
    slideNumber: Number,
    startTime: Number, // seconds: "Listen to this part"
    source: { type: String, enum: ["ai", "teacher"], default: "ai" },
  },
  { _id: false }
);

const quizSchema = new mongoose.Schema(
  {
    lectureType: { type: String, enum: ["audio", "video"], required: true },
    lectureId: { type: mongoose.Schema.Types.ObjectId, required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId },
    // draft: never published · published: students see it · hidden: published before, now hidden
    status: { type: String, enum: ["draft", "published", "hidden"], default: "draft" },
    draft: [questionSchema],
    draftChanged: { type: Boolean, default: true }, // the draft differs from the published version
    published: {
      type: new mongoose.Schema(
        { version: Number, questions: [questionSchema], publishedAt: Date },
        { _id: false }
      ),
      default: null,
    },
    model: { type: String },
    editedByTeacher: { type: Boolean, default: false },
  },
  { timestamps: true }
);

quizSchema.index({ lectureType: 1, lectureId: 1 }, { unique: true });
quizSchema.index({ courseId: 1 });

const Quiz = mongoose.model("Quiz", quizSchema, "quizzes");
export default Quiz;
