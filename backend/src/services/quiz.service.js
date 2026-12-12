import crypto from "node:crypto";
import AiJob from "../models/aiJob.model.js";
import Quiz from "../models/quiz.model.js";
import QuizAttempt from "../models/quizAttempt.model.js";

// A5 — practice quizzes (docs/design-learning-loop.md): question rules, grading, the
// generate_quiz inputs and the quiz part of lecture lists. Only models are imported here,
// so the AI job service can use it without an import cycle.

export const LIMITS = { text: 200, option: 100, explanation: 300, questions: 20, aiQuestions: 10 };
export const OPTION_COUNT = 4;

// "All of the above" / "None of the above" make weak questions (and break when options are shuffled)
const ABOVE_RULE = /\b(all|none|both)\s+of\s+(the\s+)?(above|these|them)\b|उपरोक्त|उपर्युक्त|इनमें से (कोई|सभी|सब)|सभी विकल्प/i;

const str = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const finite = (v) => (v === null || v === undefined || v === "" ? undefined : Number.isFinite(Number(v)) ? Number(v) : undefined);
const ID_PATTERN = /^[A-Za-z0-9_-]{1,16}$/;
export const newQuestionId = () => crypto.randomBytes(4).toString("hex");

// Shapes any input into a Question. Does not check the rules (see questionErrors).
export const normalizeQuestion = (raw, source = "ai") => {
  const startTime = finite(raw?.startTime);
  return {
    id: ID_PATTERN.test(raw?.id ?? "") ? raw.id : newQuestionId(),
    text: str(raw?.text ?? raw?.question),
    options: Array.isArray(raw?.options) ? raw.options.map(str) : [],
    answer: Number.isInteger(raw?.answer) ? raw.answer : -1,
    explanation: str(raw?.explanation),
    slideNumber: finite(raw?.slideNumber),
    startTime: startTime !== undefined && startTime >= 0 ? startTime : undefined,
    source,
  };
};

// What is wrong with a question, as short codes the editor translates:
//   text · textLong · options · optionEmpty · optionLong · duplicate · answer · explanationLong · aboveRule
export const questionErrors = (q) => {
  const errors = [];
  if (!q.text) errors.push("text");
  else if (q.text.length > LIMITS.text) errors.push("textLong");
  if (q.options.length !== OPTION_COUNT) errors.push("options");
  if (q.options.some((o) => !o)) errors.push("optionEmpty");
  if (q.options.some((o) => o.length > LIMITS.option)) errors.push("optionLong");
  const seen = new Set(q.options.filter(Boolean).map((o) => o.toLowerCase()));
  if (seen.size !== q.options.filter(Boolean).length) errors.push("duplicate");
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= OPTION_COUNT) errors.push("answer");
  if (q.explanation.length > LIMITS.explanation) errors.push("explanationLong");
  if (q.options.some((o) => ABOVE_RULE.test(o))) errors.push("aboveRule");
  return errors;
};

// The questions a student receives (and the snapshot an attempt is graded with).
export const publicQuestion = (q) => ({
  id: q.id,
  text: q.text,
  options: q.options,
  answer: q.answer,
  explanation: q.explanation,
  ...(q.slideNumber != null ? { slideNumber: q.slideNumber } : {}),
  ...(q.startTime != null ? { startTime: q.startTime } : {}),
});

// Grades answers against a version's questions. Never trusts a score sent by the client.
export const gradeAnswers = (questions, answers) => {
  const correct = questions.map((q, i) => answers[i] === q.answer);
  return { correct, score: correct.filter(Boolean).length, total: questions.length };
};

// ---------- generate_quiz inputs ----------

const SPLIT_WORDS = 600; // longer parts are cut into chunks of about CHUNK_WORDS
const CHUNK_WORDS = 400;
const MAX_SECTION_CHARS = 4000;
const words = (text) => text.split(/\s+/).filter(Boolean).length;

// One section per part of the lecture: the notes' sections when there are notes (they carry
// the key points), else the slides, else the whole lecture. Long parts are cut into chunks so
// a long video still gets questions spread across it.
export const buildQuizSections = ({ segments = [], notesSections = [], slides = [] }) => {
  const fromNotes = notesSections.filter((s) => Number.isFinite(s.startTime));
  const fromSlides = slides.filter((s) => Number.isFinite(s.startTime));
  const bounds = (fromNotes.length ? fromNotes : fromSlides.length ? fromSlides : [{ startTime: 0 }])
    .map((b) => ({ slideNumber: b.slideNumber, startTime: b.startTime, points: fromNotes.length ? b.points || [] : [] }))
    .sort((a, b) => a.startTime - b.startTime);

  const sections = [];
  bounds.forEach((b, i) => {
    const from = i === 0 ? -Infinity : b.startTime;
    const to = i + 1 < bounds.length ? bounds[i + 1].startTime : Infinity;
    const segs = segments.filter((s) => s.start >= from && s.start < to);
    const push = (startTime, list) => {
      const text = list.map((s) => s.text).join(" ").slice(0, MAX_SECTION_CHARS);
      if (text.trim()) sections.push({ slideNumber: b.slideNumber, startTime, text, points: b.points });
    };

    if (words(segs.map((s) => s.text).join(" ")) <= SPLIT_WORDS) return push(b.startTime, segs);
    let chunk = [];
    let count = 0;
    for (const s of segs) {
      chunk.push(s);
      count += words(s.text);
      if (count >= CHUNK_WORDS) {
        push(chunk[0] === segs[0] ? b.startTime : chunk[0].start, chunk);
        chunk = [];
        count = 0;
      }
    }
    if (chunk.length) push(chunk[0] === segs[0] ? b.startTime : chunk[0].start, chunk);
  });
  return sections;
};

// ---------- quiz part of lecture lists ----------

const key = (lectureType, ids) => ({ lectureType, lectureId: { $in: ids } });

// Teacher dashboard: { status: none|generating|failed|draft|published|hidden, version?,
// questions?, draftChanged?, generating?, error? } per lecture.
export const withQuizStatus = async (lectureType, lectures) => {
  if (!lectures.length) return lectures;
  const ids = lectures.map((l) => l._id);
  const [quizzes, jobs] = await Promise.all([
    Quiz.find(key(lectureType, ids)).select("lectureId status draft draftChanged published.version").lean(),
    AiJob.find({ type: "generate_quiz", ...key(lectureType, ids) })
      .select("lectureId status error")
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  const jobState = new Map();
  for (const job of jobs) jobState.set(String(job.lectureId), job); // the latest job wins
  const byLecture = new Map(quizzes.map((q) => [String(q.lectureId), q]));

  return lectures.map((l) => {
    const job = jobState.get(String(l._id));
    const generating = job?.status === "queued" || job?.status === "running";
    const q = byLecture.get(String(l._id));
    let quiz;
    if (q) {
      quiz = {
        status: q.status,
        questions: q.draft.length,
        ...(q.published ? { version: q.published.version } : {}),
        ...(q.published && q.draftChanged ? { draftChanged: true } : {}),
        ...(generating ? { generating: true } : {}),
      };
    } else if (generating) quiz = { status: "generating" };
    else if (job?.status === "failed") quiz = { status: "failed", error: job.error };
    else quiz = { status: "none" };
    return { ...l, quiz };
  });
};

// Student lists: quiz: { version, questions, best? } for published quizzes, else null.
// `best` is the student's best attempt: { score, total }.
export const withQuiz = async (userId, lectureType, lectures) => {
  if (!lectures.length) return lectures;
  const ids = lectures.map((l) => l._id);
  const [quizzes, attempts] = await Promise.all([
    Quiz.find({ ...key(lectureType, ids), status: "published" })
      .select("lectureId published.version published.questions.id")
      .lean(),
    QuizAttempt.find({ userId, ...key(lectureType, ids) }).select("lectureId score total").lean(),
  ]);

  const best = new Map();
  for (const a of attempts) {
    const id = String(a.lectureId);
    const current = best.get(id);
    if (!current || a.score / a.total > current.score / current.total) best.set(id, { score: a.score, total: a.total });
  }
  const byLecture = new Map(quizzes.map((q) => [String(q.lectureId), q]));

  return lectures.map((l) => {
    const q = byLecture.get(String(l._id));
    if (!q) return { ...l, quiz: null };
    const b = best.get(String(l._id));
    return { ...l, quiz: { version: q.published.version, questions: q.published.questions.length, ...(b ? { best: b } : {}) } };
  });
};
