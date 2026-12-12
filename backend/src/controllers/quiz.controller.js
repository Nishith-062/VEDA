import mongoose from "mongoose";
import Quiz from "../models/quiz.model.js";
import QuizVersion from "../models/quizVersion.model.js";
import Transcript from "../models/transcript.model.js";
import AiJob from "../models/aiJob.model.js";
import { lectureModel, enqueueJob } from "../services/aiJobs.service.js";
import { LIMITS, normalizeQuestion, questionErrors, publicQuestion } from "../services/quiz.service.js";

// A5 — practice quizzes. The lecture's teacher reviews, edits and publishes the AI draft;
// students only get the published version.

const LECTURE_TYPES = ["audio", "video"];
const quizKey = (req) => ({ lectureType: req.params.lectureType, lectureId: req.params.id });

// The teacher's own lecture, or null (also for bad ids, so nothing leaks).
const ownLecture = async (req) => {
  if (!LECTURE_TYPES.includes(req.params.lectureType) || !mongoose.Types.ObjectId.isValid(req.params.id)) return null;
  return lectureModel(req.params.lectureType)
    .findOne({ _id: req.params.id, faculty_id: req.user._id })
    .select("title course_id url audio duration slides")
    .lean();
};

const generationState = async (req) => {
  const job = await AiJob.findOne({ type: "generate_quiz", ...quizKey(req) })
    .sort({ createdAt: -1 })
    .select("status error")
    .lean();
  return {
    generating: job?.status === "queued" || job?.status === "running",
    ...(job?.status === "failed" ? { error: job.error } : {}),
  };
};

const editorView = async (req, lecture, quiz) => ({
  lecture: {
    lectureType: req.params.lectureType,
    lectureId: String(lecture._id),
    title: lecture.title,
    mediaUrl: req.params.lectureType === "audio" ? lecture.audio : lecture.url,
    duration: lecture.duration,
    slides: (lecture.slides || []).map((s) => ({ slideNumber: s.slideNumber, startTime: s.startTime })),
  },
  status: quiz?.status || "none",
  draft: quiz?.draft || [],
  draftChanged: quiz ? quiz.draftChanged : false,
  published: quiz?.published ? { version: quiz.published.version, publishedAt: quiz.published.publishedAt, questions: quiz.published.questions.length } : null,
  editedByTeacher: !!quiz?.editedByTeacher,
  limits: LIMITS,
  ...(await generationState(req)),
});

// GET /api/lectures/:lectureType/:id/quiz/draft — owning teacher
export const getQuizDraft = async (req, res) => {
  try {
    const lecture = await ownLecture(req);
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });
    const quiz = await Quiz.findOne(quizKey(req)).lean();
    res.set("Cache-Control", "no-store");
    res.status(200).json(await editorView(req, lecture, quiz));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Checks a whole question list. Returns { questions } or { errors: [{ index, errors }] }.
const checkQuestions = (raw, previous = []) => {
  if (!Array.isArray(raw) || raw.length > LIMITS.questions) {
    return { message: `Send a list of at most ${LIMITS.questions} questions.` };
  }
  const sourceOf = new Map(previous.map((q) => [q.id, q.source]));
  const questions = raw.map((q) => {
    const clean = normalizeQuestion(q, "teacher");
    clean.source = sourceOf.get(clean.id) || "teacher"; // an AI question stays "ai" after edits
    return clean;
  });
  const ids = new Set();
  for (const q of questions) {
    while (ids.has(q.id)) q.id = normalizeQuestion({}).id; // two questions can't share an id
    ids.add(q.id);
  }
  const errors = questions.map((q, index) => ({ index, errors: questionErrors(q) })).filter((e) => e.errors.length);
  return errors.length ? { errors } : { questions };
};

// PUT /api/lectures/:lectureType/:id/quiz/draft { questions } — owning teacher
export const saveQuizDraft = async (req, res) => {
  try {
    const lecture = await ownLecture(req);
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });

    let quiz = await Quiz.findOne(quizKey(req));
    const { questions, errors, message } = checkQuestions(req.body?.questions, quiz?.draft || []);
    if (message) return res.status(400).json({ message });
    if (errors) return res.status(400).json({ message: "Some questions need fixing.", errors });

    if (!quiz) quiz = new Quiz({ ...quizKey(req), courseId: lecture.course_id });
    quiz.draft = questions;
    quiz.draftChanged = true;
    quiz.editedByTeacher = true;
    await quiz.save();
    res.status(200).json(await editorView(req, lecture, quiz.toObject()));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/lectures/:lectureType/:id/quiz/publish [{ questions }] — owning teacher.
// Saves the questions sent (if any), then makes the draft the next published version.
export const publishQuiz = async (req, res) => {
  try {
    const lecture = await ownLecture(req);
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });

    let quiz = await Quiz.findOne(quizKey(req));
    if (req.body?.questions !== undefined) {
      const { questions, errors, message } = checkQuestions(req.body.questions, quiz?.draft || []);
      if (message) return res.status(400).json({ message });
      if (errors) return res.status(400).json({ message: "Some questions need fixing.", errors });
      if (!quiz) quiz = new Quiz({ ...quizKey(req), courseId: lecture.course_id });
      quiz.draft = questions;
      quiz.editedByTeacher = true;
    }
    if (!quiz?.draft.length) return res.status(400).json({ message: "Add at least one question before publishing." });
    const invalid = quiz.draft.some((q) => questionErrors(normalizeQuestion(q.toObject?.() ?? q)).length);
    if (invalid) return res.status(400).json({ message: "Some questions need fixing." });

    const version = (quiz.published?.version || 0) + 1;
    const questions = quiz.draft.map((q) => (q.toObject ? q.toObject() : q));
    const publishedAt = new Date();
    if (!quiz.isNew) await quiz.save(); // keep the draft if the snapshot below fails
    await QuizVersion.create({ quizId: quiz._id, version, questions, publishedAt });

    quiz.published = { version, questions, publishedAt };
    quiz.status = "published";
    quiz.draftChanged = false;
    quiz.courseId = lecture.course_id;
    await quiz.save();
    res.status(200).json(await editorView(req, lecture, quiz.toObject()));
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "The quiz was published at the same time elsewhere. Reload and try again." });
    res.status(500).json({ message: err.message });
  }
};

// POST /api/lectures/:lectureType/:id/quiz/visibility { hidden } — owning teacher
export const setQuizVisibility = async (req, res) => {
  try {
    const lecture = await ownLecture(req);
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });
    const quiz = await Quiz.findOne(quizKey(req));
    if (!quiz?.published) return res.status(400).json({ message: "Publish the quiz first." });
    quiz.status = req.body?.hidden ? "hidden" : "published";
    await quiz.save();
    res.status(200).json(await editorView(req, lecture, quiz.toObject()));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/lectures/:lectureType/:id/quiz/generate — owning teacher: "Make a new draft".
// Replaces the draft when it arrives; the published version is never touched.
export const generateQuiz = async (req, res) => {
  try {
    const lecture = await ownLecture(req);
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });
    if (!(await Transcript.exists(quizKey(req)))) {
      return res.status(409).json({ message: "The lecture has no transcript yet, so a quiz can't be drafted." });
    }
    await enqueueJob("generate_quiz", req.params.lectureType, lecture._id, { replace: true });
    const quiz = await Quiz.findOne(quizKey(req)).lean();
    res.status(202).json(await editorView(req, lecture, quiz));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/lectures/:lectureType/:id/quiz[?v=<version>] — course members (route checks access).
// Only a published quiz is returned. The versioned URL never changes, so it is cached for a year.
export const getQuiz = async (req, res) => {
  try {
    const quiz = await Quiz.findOne({ ...quizKey(req), status: "published" }).select("published lectureType lectureId").lean();
    if (!quiz?.published) return res.status(404).json({ message: "No practice quiz for this lecture" });

    const versioned = Number(req.query.v) === quiz.published.version;
    res.set("Cache-Control", versioned ? "private, max-age=31536000, immutable" : "no-cache");
    res.status(200).json({
      lectureType: quiz.lectureType,
      lectureId: quiz.lectureId,
      version: quiz.published.version,
      questions: quiz.published.questions.map(publicQuestion),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
