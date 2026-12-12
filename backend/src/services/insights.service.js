import User from "../models/user.model.js";
import AudioLecture from "../models/audioLecture.model.js";
import Lecture from "../models/videoLecture.model.js";
import LectureProgress from "../models/lectureProgress.model.js";
import Quiz from "../models/quiz.model.js";
import QuizAttempt from "../models/quizAttempt.model.js";
import { PUBLISHED } from "./access.service.js";
import { asBuffer, BUCKET_SECONDS } from "./progress.service.js";

// A8 — teacher insights (docs/design-learning-loop.md). No AI and no background jobs: plain
// queries when the page is opened, cached in memory for a few minutes (one Render instance).
// Only students currently in the course's department are counted.

export const CACHE_MS = 5 * 60 * 1000;
export const MAX_POINTS = 120; // "where students stop" is downsampled to at most this many points
export const DUE_AFTER_DAYS = 7; // lectures older than this count for "needs attention"
const DAY = 24 * 60 * 60 * 1000;

const cache = new Map(); // key → { at, data }
export const clearInsightsCache = () => cache.clear();

export const cached = async (key, compute, now = Date.now()) => {
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return hit.data;
  const data = await compute();
  if (cache.size > 500) {
    for (const [k, v] of cache) if (now - v.at >= CACHE_MS) cache.delete(k);
  }
  cache.set(key, { at: now, data });
  return data;
};

const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const mean = (values) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null);
const key = (type, id) => `${type}:${id}`;
const started = (p) => p.heardSeconds > 0 || !!p.completedAt;

const studentsOf = (course) =>
  User.find({ role: "Student", department_id: course.department_id }).select("fullName email").sort({ fullName: 1 }).lean();

const publishedLectures = async (courseId) => {
  const [audio, video] = await Promise.all([
    AudioLecture.find({ course_id: courseId, ...PUBLISHED }).select("title createdAt duration").lean(),
    Lecture.find({ course_id: courseId }).select("title createdAt duration").lean(),
  ]);
  return [
    ...audio.map((l) => ({ ...l, lectureType: "audio" })),
    ...video.map((l) => ({ ...l, lectureType: "video" })),
  ].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
};

// GET /api/teacher/courses/:courseId/insights
//   overview: { students, lectures, avgCompletion }
//   lectures: [{ lectureType, lectureId, title, createdAt, started, completed, quizTakers, avgScore }]
//   students: [{ id, name, email, completed, due, dueCompleted, lastActive, avgScore, quizzes, attention: [] }]
// Percentages are 0–100. Scores use each student's first attempt at each quiz.
export const courseInsights = async (course, now = new Date()) => {
  const [students, lectures] = await Promise.all([studentsOf(course), publishedLectures(course._id)]);
  const studentIds = students.map((s) => s._id);
  const [progress, attempts, lastAttempts] = await Promise.all([
    LectureProgress.find({ courseId: course._id, userId: { $in: studentIds } })
      .select("userId lectureType lectureId heardSeconds completedAt positionAt updatedAt")
      .lean(),
    QuizAttempt.find({ courseId: course._id, userId: { $in: studentIds }, first: true })
      .select("userId lectureType lectureId score total")
      .lean(),
    // Retakes count as activity too
    QuizAttempt.aggregate([
      { $match: { courseId: course._id, userId: { $in: studentIds } } },
      { $group: { _id: "$userId", last: { $max: "$finishedAt" } } },
    ]),
  ]);

  const lectureKeys = new Set(lectures.map((l) => key(l.lectureType, l._id)));
  const dueKeys = new Set(
    lectures.filter((l) => now - new Date(l.createdAt) > DUE_AFTER_DAYS * DAY).map((l) => key(l.lectureType, l._id))
  );

  const perLecture = new Map(lectures.map((l) => [key(l.lectureType, l._id), { started: 0, completed: 0, scores: [] }]));
  const perStudent = new Map(students.map((s) => [String(s._id), { completed: 0, dueCompleted: 0, last: null, scores: [] }]));
  const touch = (row, date) => {
    if (date && (!row.last || new Date(date) > row.last)) row.last = new Date(date);
  };

  for (const p of progress) {
    const k = key(p.lectureType, p.lectureId);
    const lecture = perLecture.get(k);
    const student = perStudent.get(String(p.userId));
    if (!lecture || !student) continue; // a deleted lecture
    if (started(p)) lecture.started++;
    if (p.completedAt) {
      lecture.completed++;
      student.completed++;
      if (dueKeys.has(k)) student.dueCompleted++;
    }
    touch(student, p.positionAt || p.updatedAt);
  }
  for (const a of attempts) {
    const lecture = perLecture.get(key(a.lectureType, a.lectureId));
    const student = perStudent.get(String(a.userId));
    if (!lecture || !student || !a.total) continue;
    const score = (a.score / a.total) * 100;
    lecture.scores.push(score);
    student.scores.push(score);
  }
  for (const a of lastAttempts) {
    const student = perStudent.get(String(a._id));
    if (student) touch(student, a.last);
  }

  const totalCompleted = [...perStudent.values()].reduce((n, s) => n + s.completed, 0);
  return {
    generatedAt: now,
    overview: {
      students: students.length,
      lectures: lectures.length,
      avgCompletion: pct(totalCompleted, students.length * lectures.length),
    },
    lectures: lectures.map((l) => {
      const row = perLecture.get(key(l.lectureType, l._id));
      return {
        lectureType: l.lectureType,
        lectureId: l._id,
        title: l.title,
        createdAt: l.createdAt,
        started: pct(row.started, students.length),
        completed: pct(row.completed, students.length),
        quizTakers: row.scores.length,
        avgScore: mean(row.scores),
      };
    }),
    students: students.map((s) => {
      const row = perStudent.get(String(s._id));
      const avgScore = mean(row.scores);
      const attention = [];
      if (dueKeys.size && row.dueCompleted / dueKeys.size < 0.5) attention.push("behind");
      if (avgScore !== null && avgScore < 50) attention.push("lowScore");
      return {
        id: s._id,
        name: s.fullName,
        email: s.email,
        completed: Math.min(row.completed, lectureKeys.size),
        due: dueKeys.size,
        dueCompleted: row.dueCompleted,
        lastActive: row.last,
        avgScore,
        quizzes: row.scores.length,
        attention,
      };
    }),
  };
};

// Share of students (who started the lecture) that heard each 10-second bucket, as at most
// MAX_POINTS points: [{ t: seconds, p: 0–100 }].
export const listeningCurve = (bitmaps, duration, startedCount) => {
  const buckets = duration > 0 ? Math.ceil(duration / BUCKET_SECONDS) : Math.max(0, ...bitmaps.map((b) => b.length * 8));
  if (!buckets || !startedCount) return [];
  const counts = new Array(buckets).fill(0);
  for (const heard of bitmaps) {
    for (let i = 0; i < buckets && i >> 3 < heard.length; i++) {
      if (heard[i >> 3] & (1 << (i & 7))) counts[i]++;
    }
  }
  const step = Math.ceil(buckets / MAX_POINTS);
  const points = [];
  for (let start = 0; start < buckets; start += step) {
    const slice = counts.slice(start, start + step);
    const avg = slice.reduce((a, b) => a + b, 0) / slice.length;
    points.push({ t: start * BUCKET_SECONDS, p: Math.round((avg / startedCount) * 100) });
  }
  return points;
};

// Per question: % right and the most chosen wrong option, from each student's first try at
// the current version (earlier versions had other questions).
export const questionStats = (questions, attempts) => {
  const firstTry = new Map();
  for (const a of [...attempts].sort((x, y) => new Date(x.finishedAt) - new Date(y.finishedAt))) {
    if (!firstTry.has(String(a.userId))) firstTry.set(String(a.userId), a);
  }
  const tries = [...firstTry.values()];
  return {
    attempts: tries.length,
    avgScore: mean(tries.filter((a) => a.total).map((a) => (a.score / a.total) * 100)),
    questions: questions.map((q, i) => {
      const chosen = [0, 0, 0, 0];
      let right = 0;
      let answered = 0;
      for (const a of tries) {
        const answer = a.answers?.[i];
        if (answer === null || answer === undefined) continue;
        answered++;
        if (answer === q.answer) right++;
        else chosen[answer]++;
      }
      const wrong = chosen.map((count, option) => ({ option, count })).filter((w) => w.count > 0).sort((a, b) => b.count - a.count)[0];
      return {
        id: q.id,
        text: q.text,
        answer: q.answer,
        options: q.options,
        ...(q.slideNumber != null ? { slideNumber: q.slideNumber } : {}),
        ...(q.startTime != null ? { startTime: q.startTime } : {}),
        answered,
        correct: answered ? pct(right, answered) : null,
        topWrong: wrong || null,
      };
    }),
  };
};

// GET /api/teacher/lectures/:lectureType/:id/insights
export const lectureInsights = async (lectureType, lecture, course, now = new Date()) => {
  const students = await studentsOf(course);
  const studentIds = students.map((s) => s._id);
  const [progress, quiz] = await Promise.all([
    LectureProgress.find({ lectureType, lectureId: lecture._id, userId: { $in: studentIds } })
      .select("userId heard heardSeconds completedAt duration")
      .lean(),
    Quiz.findOne({ lectureType, lectureId: lecture._id }).select("status published").lean(),
  ]);

  const startedRows = progress.filter(started);
  const duration = lecture.duration || Math.max(0, ...progress.map((p) => p.duration || 0));

  let quizStats = null;
  if (quiz?.published) {
    const attempts = await QuizAttempt.find({ quizId: quiz._id, version: quiz.published.version, userId: { $in: studentIds } })
      .select("userId answers score total finishedAt")
      .lean();
    quizStats = { version: quiz.published.version, status: quiz.status, ...questionStats(quiz.published.questions, attempts) };
  }

  return {
    generatedAt: now,
    lecture: {
      lectureType,
      lectureId: lecture._id,
      title: lecture.title,
      duration,
      slides: (lecture.slides || []).map((s) => ({ slideNumber: s.slideNumber, startTime: s.startTime })),
    },
    students: students.length,
    started: startedRows.length,
    completed: progress.filter((p) => p.completedAt).length,
    curve: listeningCurve(startedRows.map((p) => asBuffer(p.heard)), duration, startedRows.length),
    quiz: quizStats,
  };
};
