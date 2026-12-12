import mongoose from "mongoose";
import { questionSchema } from "./quiz.model.js";

// A5 — immutable copy of every published quiz version. Attempts are graded against the
// version they were taken on, so editing a quiz never changes old scores.
const quizVersionSchema = new mongoose.Schema({
  quizId: { type: mongoose.Schema.Types.ObjectId, required: true },
  version: { type: Number, required: true },
  questions: [questionSchema],
  publishedAt: { type: Date, default: Date.now },
});

quizVersionSchema.index({ quizId: 1, version: 1 }, { unique: true });

const QuizVersion = mongoose.model("QuizVersion", quizVersionSchema, "quiz_versions");
export default QuizVersion;
