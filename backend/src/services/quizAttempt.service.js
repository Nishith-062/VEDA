import mongoose from "mongoose";
import Quiz from "../models/quiz.model.js";
import QuizVersion from "../models/quizVersion.model.js";
import QuizAttempt from "../models/quizAttempt.model.js";
import { findViewableLecture } from "./access.service.js";
import { gradeAnswers, OPTION_COUNT } from "./quiz.service.js";

// A5 — quiz attempts sent with POST /api/students/sync. An attempt is an event with a
// client UUID: a resent attempt is stored once, and the score is always computed here from
// the answers and the version's snapshot (a score sent by the phone is ignored).

export const MAX_SYNC_ATTEMPTS = 50;
const ATTEMPT_ID = /^[A-Za-z0-9-]{8,64}$/;

const toDate = (v) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

// Returns the cleaned attempt, or null when its shape is wrong.
export const parseAttempt = (raw, now = new Date()) => {
  if (!raw || typeof raw !== "object") return null;
  const { attemptId, lectureType, lectureId, version, answers } = raw;
  if (typeof attemptId !== "string" || !ATTEMPT_ID.test(attemptId)) return null;
  if (!["audio", "video"].includes(lectureType) || !mongoose.Types.ObjectId.isValid(lectureId)) return null;
  if (!Number.isInteger(version) || version < 1) return null;
  if (!Array.isArray(answers) || answers.length > 100) return null;
  if (!answers.every((a) => a === null || (Number.isInteger(a) && a >= 0 && a < OPTION_COUNT))) return null;

  // Phone clocks can be wrong: never in the future, and started ≤ finished
  let finishedAt = toDate(raw.finishedAt) || now;
  if (finishedAt > now) finishedAt = now;
  let startedAt = toDate(raw.startedAt) || finishedAt;
  if (startedAt > finishedAt) startedAt = finishedAt;
  return { attemptId, lectureType, lectureId: String(lectureId), version, answers, startedAt, finishedAt };
};

const receipt = (attemptId, status, attempt) => ({
  attemptId,
  status,
  ...(attempt ? { score: attempt.score, total: attempt.total } : {}),
});

// Marks the earliest attempt (by finishedAt) of a student at a quiz as `first`.
// Recomputed after every insert, so attempts arriving out of order still end up right.
const markFirst = async (userId, quizId) => {
  const earliest = await QuizAttempt.findOne({ userId, quizId })
    .sort({ finishedAt: 1, attemptId: 1 })
    .select("_id")
    .lean();
  if (!earliest) return;
  await QuizAttempt.updateMany({ userId, quizId, _id: { $ne: earliest._id }, first: true }, { $set: { first: false } });
  await QuizAttempt.updateOne({ _id: earliest._id }, { $set: { first: true } });
};

// → [{ attemptId, status: "saved" | "duplicate" | "rejected", score?, total? }]
export const syncAttempts = async (user, rawAttempts, now = new Date()) => {
  const receipts = [];
  const lectures = new Map(); // "<type>:<id>" → { lecture } | { error }
  const versions = new Map(); // "<quizId>:<version>" → snapshot | null

  for (const raw of rawAttempts) {
    const attempt = parseAttempt(raw, now);
    const id = typeof raw?.attemptId === "string" ? raw.attemptId.slice(0, 64) : null;
    if (!attempt) {
      receipts.push(receipt(id, "rejected"));
      continue;
    }

    const stored = await QuizAttempt.findOne({ attemptId: attempt.attemptId }).select("userId score total").lean();
    if (stored) {
      const own = String(stored.userId) === String(user._id);
      receipts.push(own ? receipt(attempt.attemptId, "duplicate", stored) : receipt(attempt.attemptId, "rejected"));
      continue;
    }

    const lectureKey = `${attempt.lectureType}:${attempt.lectureId}`;
    if (!lectures.has(lectureKey)) {
      lectures.set(lectureKey, await findViewableLecture(user, attempt.lectureType, attempt.lectureId, "_id"));
    }
    const { lecture, error } = lectures.get(lectureKey);
    if (error || user.role !== "Student") {
      receipts.push(receipt(attempt.attemptId, "rejected"));
      continue;
    }

    const quiz = await Quiz.findOne({ lectureType: attempt.lectureType, lectureId: lecture._id }).select("_id").lean();
    const versionKey = `${quiz?._id}:${attempt.version}`;
    if (quiz && !versions.has(versionKey)) {
      versions.set(versionKey, await QuizVersion.findOne({ quizId: quiz._id, version: attempt.version }).lean());
    }
    const snapshot = quiz && versions.get(versionKey);
    if (!snapshot || attempt.answers.length !== snapshot.questions.length) {
      receipts.push(receipt(attempt.attemptId, "rejected"));
      continue;
    }

    const graded = gradeAnswers(snapshot.questions, attempt.answers);
    try {
      const saved = await QuizAttempt.create({
        ...attempt,
        ...graded,
        userId: user._id,
        quizId: quiz._id,
        courseId: lecture.course_id,
        receivedAt: now,
      });
      await markFirst(user._id, quiz._id);
      receipts.push(receipt(attempt.attemptId, "saved", saved));
    } catch (err) {
      if (err.code !== 11000) throw err;
      // The same attempt arrived in a parallel request
      const again = await QuizAttempt.findOne({ attemptId: attempt.attemptId }).select("userId score total").lean();
      const own = again && String(again.userId) === String(user._id);
      receipts.push(own ? receipt(attempt.attemptId, "duplicate", again) : receipt(attempt.attemptId, "rejected"));
    }
  }
  return receipts;
};
