// A5 — practice quizzes on the phone (docs/design-learning-loop.md). Pure functions, so they
// are unit-tested and work offline. The rules match the backend's (services/quiz.service.js).

export const LIMITS = { text: 200, option: 100, explanation: 300, questions: 20 };
const ABOVE_RULE = /\b(all|none|both)\s+of\s+(the\s+)?(above|these|them)\b|उपरोक्त|उपर्युक्त|इनमें से (कोई|सभी|सब)|सभी विकल्प/i;
const clean = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

// Same codes as the backend: text · textLong · options · optionEmpty · optionLong ·
// duplicate · answer · explanationLong · aboveRule
export const questionErrors = (q) => {
  const text = clean(q?.text);
  const options = Array.isArray(q?.options) ? q.options.map(clean) : [];
  const errors = [];
  if (!text) errors.push("text");
  else if (text.length > LIMITS.text) errors.push("textLong");
  if (options.length !== 4) errors.push("options");
  if (options.some((o) => !o)) errors.push("optionEmpty");
  if (options.some((o) => o.length > LIMITS.option)) errors.push("optionLong");
  const filled = options.filter(Boolean).map((o) => o.toLowerCase());
  if (new Set(filled).size !== filled.length) errors.push("duplicate");
  if (!Number.isInteger(q?.answer) || q.answer < 0 || q.answer > 3) errors.push("answer");
  if (clean(q?.explanation).length > LIMITS.explanation) errors.push("explanationLong");
  if (options.some((o) => ABOVE_RULE.test(o))) errors.push("aboveRule");
  return errors;
};

export const canPublish = (questions) =>
  questions.length > 0 && questions.length <= LIMITS.questions && questions.every((q) => !questionErrors(q).length);

export const blankQuestion = () => ({ id: Math.random().toString(36).slice(2, 10), text: "", options: ["", "", "", ""], answer: 0, explanation: "" });

// Same scoring as the server (which grades again and is the one that counts).
export const gradeAnswers = (questions, answers) => {
  const correct = questions.map((q, i) => answers[i] === q.answer);
  return { correct, score: correct.filter(Boolean).length, total: questions.length };
};

const ratio = (r) => (r && r.total ? r.score / r.total : -1);
// The better of two results { score, total } (either may be missing).
export const betterResult = (a, b) => (ratio(b) > ratio(a) ? b : a) || null;

export const newAttemptId = () =>
  globalThis.crypto?.randomUUID?.() ||
  "a-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);

// An outbox record → the item POST /api/students/sync expects
export const toAttemptItem = (r) => ({
  attemptId: r.id,
  lectureType: r.lectureType,
  lectureId: r.lectureId,
  version: r.version,
  answers: r.answers,
  startedAt: r.startedAt,
  finishedAt: r.finishedAt,
});

// Where "Listen to this part" goes: the lecture page at the question's time.
export const partPath = (lectureType, lectureId, startTime) => {
  const base = lectureType === "audio" ? `/student/Audiolecture/${lectureId}` : `/student/video/${lectureId}`;
  return Number.isFinite(startTime) ? `${base}?t=${Math.max(1, Math.floor(startTime))}` : base;
};

export const quizPath = (lectureType, lectureId) => `/student/quiz/${lectureType}/${lectureId}`;
