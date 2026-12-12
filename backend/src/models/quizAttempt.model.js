import mongoose from "mongoose";

// A5 — one finished practice-quiz attempt. Created offline on the phone (attemptId is a
// client UUID, so a resent attempt is stored once) and graded again by the server.
const quizAttemptSchema = new mongoose.Schema({
  attemptId: { type: String, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  quizId: { type: mongoose.Schema.Types.ObjectId, required: true },
  courseId: { type: mongoose.Schema.Types.ObjectId },
  lectureType: { type: String, enum: ["audio", "video"], required: true },
  lectureId: { type: mongoose.Schema.Types.ObjectId, required: true },
  version: { type: Number, required: true },
  answers: [{ type: Number, default: null }], // option index per question, null = skipped
  correct: [Boolean],
  score: { type: Number, required: true },
  total: { type: Number, required: true },
  first: { type: Boolean, default: false }, // the student's earliest attempt at this quiz
  startedAt: Date,
  finishedAt: { type: Date, required: true },
  receivedAt: { type: Date, default: Date.now },
});

quizAttemptSchema.index({ attemptId: 1 }, { unique: true });
quizAttemptSchema.index({ quizId: 1, userId: 1 });
quizAttemptSchema.index({ courseId: 1 });
quizAttemptSchema.index({ userId: 1, lectureType: 1, lectureId: 1 });

const QuizAttempt = mongoose.model("QuizAttempt", quizAttemptSchema, "quiz_attempts");
export default QuizAttempt;
