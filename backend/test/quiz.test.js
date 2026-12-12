// Phase 7 — A5 AI practice quizzes (docs/design-learning-loop.md).
import { start, stop, api, baseUrl } from "./helpers.js";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";

const PW = "password123";
const WORKER = { "x-worker-token": "test-worker-token" };

let AiJob, Quiz, QuizAttempt, QuizVersion, svc;
let course, otherCourse, lecture, video, otherLecture;
const tokens = {};
const tokenFor = async (email) =>
  (tokens[email] ??= (await api("POST", "/user/login", { body: { email, password: PW } })).data.token);

const worker = async (p, body) => {
  const res = await fetch(baseUrl + "/worker" + p, {
    method: "POST",
    headers: { "content-type": "application/json", ...WORKER },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
};
const claim = (types) => worker("/jobs/claim", { workerId: "w1", types });
const complete = async (jobId, result) => {
  const form = new FormData();
  form.append("workerId", "w1");
  form.append("result", new Blob([JSON.stringify(result)], { type: "application/json" }), "result.json");
  const res = await fetch(`${baseUrl}/worker/jobs/${jobId}/complete`, { method: "POST", headers: WORKER, body: form });
  return { status: res.status, data: await res.json() };
};

const q = (text, answer = 0, extra = {}) => ({
  text,
  options: [`${text} A`, `${text} B`, `${text} C`, `${text} D`],
  answer,
  explanation: "Because the lecture says so.",
  startTime: 5,
  ...extra,
});

const teacher = async (method, path, body) => api(method, `/lectures/audio/${lecture._id}/quiz${path}`, { token: await tokenFor("t@q.io"), body });
const studentList = async (email = "s@q.io") =>
  (await api("GET", `/students/audiocourses/${course._id}/lectures`, { token: await tokenFor(email) })).data.lectures;
const sync = async (attempts, email = "s@q.io") => api("POST", "/students/sync", { token: await tokenFor(email), body: { attempts } });
const attempt = (id, answers, extra = {}) => ({
  attemptId: id,
  lectureType: "audio",
  lectureId: String(lecture._id),
  version: 1,
  answers,
  startedAt: "2026-12-01T10:00:00Z",
  finishedAt: "2026-12-01T10:05:00Z",
  ...extra,
});

before(async () => {
  await start();
  const { default: User } = await import("../src/models/user.model.js");
  const { default: College } = await import("../src/models/college.model.js");
  const { default: Department } = await import("../src/models/department.model.js");
  const { default: Course } = await import("../src/models/course.model.js");
  const { default: AudioLecture } = await import("../src/models/audioLecture.model.js");
  const { default: Lecture } = await import("../src/models/videoLecture.model.js");
  const { default: Transcript } = await import("../src/models/transcript.model.js");
  const { default: LectureNotes } = await import("../src/models/lectureNotes.model.js");
  ({ default: AiJob } = await import("../src/models/aiJob.model.js"));
  ({ default: Quiz } = await import("../src/models/quiz.model.js"));
  ({ default: QuizAttempt } = await import("../src/models/quizAttempt.model.js"));
  ({ default: QuizVersion } = await import("../src/models/quizVersion.model.js"));
  const { hashPassword } = await import("../src/services/password.service.js");
  svc = await import("../src/services/quiz.service.js");

  const college = await College.create({ name: "Quiz College" });
  const deptA = await Department.create({ name: "CSE", college_id: college._id });
  const deptB = await Department.create({ name: "ECE", college_id: college._id });
  const base = { password: await hashPassword(PW), isVerified: true, approvalStatus: "approved", college_id: college._id };
  const t = await User.create({ ...base, role: "Teacher", fullName: "T", email: "t@q.io", department_id: deptA._id });
  const t2 = await User.create({ ...base, role: "Teacher", fullName: "T2", email: "t2@q.io", department_id: deptB._id });
  await User.create({ ...base, role: "Student", fullName: "S", email: "s@q.io", department_id: deptA._id });
  await User.create({ ...base, role: "Student", fullName: "S2", email: "s2@q.io", department_id: deptA._id });
  await User.create({ ...base, role: "Student", fullName: "SB", email: "sb@q.io", department_id: deptB._id });

  course = await Course.create({ course_name: "Biology", faculty_id: t._id, college_id: college._id, department_id: deptA._id });
  otherCourse = await Course.create({ course_name: "Circuits", faculty_id: t2._id, college_id: college._id, department_id: deptB._id });
  const audio = (c, owner) =>
    AudioLecture.create({
      title: "Cells",
      faculty_id: owner._id,
      course_id: c._id,
      originalSize: 1,
      audio: "https://media.test/a.webm",
      duration: 120,
      slides: [
        { slideNumber: 1, slideUrl: "https://media.test/1.webp", startTime: 0 },
        { slideNumber: 2, slideUrl: "https://media.test/2.webp", startTime: 60 },
      ],
    });
  lecture = await audio(course, t);
  otherLecture = await audio(otherCourse, t2);
  video = await Lecture.create({
    title: "Video",
    faculty_id: t._id,
    course_id: course._id,
    course_name: "Biology",
    url: "https://media.test/v.mp4",
    originalSize: 5,
    compressedSize: 2,
    duration: 60,
  });

  await Transcript.create({
    lectureType: "audio",
    lectureId: lecture._id,
    language: "en",
    segments: [
      { start: 0, end: 30, text: "Cells are the basic unit of life and every cell has a membrane." },
      { start: 60, end: 90, text: "The nucleus stores DNA, the instructions of the cell." },
    ],
  });
  await LectureNotes.create({
    lectureType: "audio",
    lectureId: lecture._id,
    summary: "Cells.",
    sections: [
      { slideNumber: 1, startTime: 0, points: ["Cells are the unit of life"] },
      { slideNumber: 2, startTime: 60, points: ["The nucleus stores DNA"] },
    ],
  });
});

after(stop);

describe("A5 — question rules and sections", () => {
  test("questions need 4 distinct options, a valid answer and no 'all of the above'", () => {
    const errors = (raw) => svc.questionErrors(svc.normalizeQuestion(raw));
    assert.deepEqual(errors(q("Good")), []);
    assert.ok(errors({ ...q("Few"), options: ["a", "b", "c"] }).includes("options"));
    assert.ok(errors({ ...q("Dup"), options: ["Yes", "yes ", "No", "Maybe"] }).includes("duplicate"));
    assert.ok(errors({ ...q("Ans"), answer: 4 }).includes("answer"));
    assert.ok(errors({ ...q("Above"), options: ["a", "b", "c", "All of the above"] }).includes("aboveRule"));
    assert.ok(errors({ ...q("Hindi"), options: ["क", "ख", "ग", "इनमें से कोई नहीं"] }).includes("aboveRule"));
    assert.ok(errors({ ...q("x"), text: "y".repeat(201) }).includes("textLong"));
    assert.ok(errors({ ...q("Empty"), options: ["a", "", "c", "d"] }).includes("optionEmpty"));
  });

  test("sections follow the notes, and long parts are cut into chunks", () => {
    const segments = Array.from({ length: 30 }, (_, i) => ({ start: i * 10, end: i * 10 + 10, text: "word ".repeat(50).trim() }));
    const sections = svc.buildQuizSections({
      segments,
      notesSections: [
        { slideNumber: 1, startTime: 0, points: ["p1"] },
        { slideNumber: 2, startTime: 50, points: ["p2"] },
      ],
    });
    // Part 1: 5 segments × 50 words (kept whole). Part 2: 25 × 50 = 1250 words → chunks of 400
    assert.equal(sections[0].startTime, 0);
    assert.deepEqual(sections[0].points, ["p1"]);
    assert.deepEqual(sections.slice(1).map((s) => s.startTime), [50, 130, 210, 290]);
    assert.ok(sections.slice(1).every((s) => s.slideNumber === 2 && s.points[0] === "p2"));
  });
});

describe("A5 — AI draft", () => {
  test("finished notes queue a quiz draft with transcript sections and key points", async () => {
    const notesJob = await AiJob.create({ type: "generate_notes", lectureType: "audio", lectureId: lecture._id });
    await claim(["generate_notes"]);
    const done = await complete(notesJob._id, { summary: "Cells.", sections: [
      { slideNumber: 1, startTime: 0, points: ["Cells are the unit of life"] },
      { slideNumber: 2, startTime: 60, points: ["The nucleus stores DNA"] },
    ] });
    assert.equal(done.status, 200);

    const c = await claim(["generate_quiz"]);
    assert.equal(c.data.job.type, "generate_quiz");
    assert.equal(c.data.inputs.title, "Cells");
    assert.equal(c.data.inputs.language, "en");
    assert.equal(c.data.inputs.sections.length, 2);
    assert.match(c.data.inputs.sections[1].text, /nucleus stores DNA/);
    assert.deepEqual(c.data.inputs.sections[1].points, ["The nucleus stores DNA"]);
    assert.equal(c.data.inputs.sections[1].startTime, 60);

    const result = {
      model: "test-llm",
      questions: [q("What is the unit of life"), q("Where is DNA stored", 2), { ...q("Bad"), options: ["x", "x", "y", "z"] }],
    };
    assert.equal((await complete(c.data.job.id, result)).status, 200);
    const quiz = await Quiz.findOne({ lectureId: lecture._id }).lean();
    assert.equal(quiz.status, "draft");
    assert.equal(quiz.draft.length, 2, "the invalid question is dropped");
    assert.equal(quiz.draft[0].source, "ai");
    assert.ok(quiz.draft[0].id);
  });

  test("a draft is never shown to students", async () => {
    const r = await api("GET", `/lectures/audio/${lecture._id}/quiz`, { token: await tokenFor("s@q.io") });
    assert.equal(r.status, 404);
    assert.equal((await studentList())[0].quiz, null);

    const teacherList = await api("GET", "/teacher/lectures", { token: await tokenFor("t@q.io") });
    const row = teacherList.data.lectures.find((l) => String(l._id) === String(lecture._id));
    assert.deepEqual(row.quiz, { status: "draft", questions: 2 });
    const videoRow = teacherList.data.lectures.find((l) => String(l._id) === String(video._id));
    assert.deepEqual(videoRow.quiz, { status: "none" });
  });

  test("notes made again don't queue another draft once a quiz exists", async () => {
    const notesJob = await AiJob.create({ type: "generate_notes", lectureType: "audio", lectureId: lecture._id });
    await claim(["generate_notes"]);
    await complete(notesJob._id, { summary: "Cells again." });
    assert.equal(await AiJob.countDocuments({ type: "generate_quiz", status: "queued" }), 0);
  });

  test("a result with no usable question fails the job with a reason", async () => {
    const job = await AiJob.create({ type: "generate_quiz", lectureType: "audio", lectureId: lecture._id, params: { replace: true } });
    await claim(["generate_quiz"]);
    const r = await complete(job._id, { questions: [{ text: "Only text" }] });
    assert.equal(r.status, 400);
    const failed = await AiJob.findById(job._id).lean();
    assert.equal(failed.status, "failed");
    assert.match(failed.error, /No usable questions/);
    assert.equal((await Quiz.findOne({ lectureId: lecture._id })).draft.length, 2, "the draft is untouched");
  });
});

describe("A5 — teacher editing and publishing", () => {
  test("only the lecture's teacher can open or change the draft", async () => {
    assert.equal((await teacher("GET", "/draft")).status, 200);
    const other = await api("GET", `/lectures/audio/${lecture._id}/quiz/draft`, { token: await tokenFor("t2@q.io") });
    assert.equal(other.status, 404);
    const student = await api("GET", `/lectures/audio/${lecture._id}/quiz/draft`, { token: await tokenFor("s@q.io") });
    assert.equal(student.status, 403);
    const put = await api("PUT", `/lectures/audio/${lecture._id}/quiz/draft`, { token: await tokenFor("t2@q.io"), body: { questions: [] } });
    assert.equal(put.status, 404);
  });

  test("saving checks every question and reports which ones need fixing", async () => {
    const r = await teacher("PUT", "/draft", { questions: [q("Fine"), { ...q("Broken"), answer: 7 }] });
    assert.equal(r.status, 400);
    assert.deepEqual(r.data.errors, [{ index: 1, errors: ["answer"] }]);
  });

  test("the teacher edits, adds and publishes; AI questions keep their source", async () => {
    const draft = (await teacher("GET", "/draft")).data;
    assert.equal(draft.lecture.mediaUrl, "https://media.test/a.webm");
    const [first, second] = draft.draft;
    const questions = [
      { ...first, text: "What is the basic unit of life?" },
      second,
      q("Which part stores DNA?", 1, { source: "ai" }), // a new question can't claim to be AI
    ];
    const saved = await teacher("PUT", "/draft", { questions });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.data.draft.map((x) => x.source), ["ai", "ai", "teacher"]);
    assert.equal(saved.data.status, "draft");

    const published = await teacher("POST", "/publish");
    assert.equal(published.status, 200);
    assert.equal(published.data.status, "published");
    assert.equal(published.data.published.version, 1);
    assert.equal(published.data.draftChanged, false);
    assert.equal(await QuizVersion.countDocuments(), 1);
  });

  test("students in the course get the published quiz with versioned caching", async () => {
    const r = await api("GET", `/lectures/audio/${lecture._id}/quiz?v=1`, { token: await tokenFor("s@q.io") });
    assert.equal(r.status, 200);
    assert.equal(r.data.version, 1);
    assert.equal(r.data.questions.length, 3);
    assert.equal(r.data.questions[2].answer, 1, "the key comes with the quiz for offline feedback");
    assert.equal(r.data.questions[0].source, undefined);
    assert.match(r.headers.get("cache-control"), /immutable/);
    assert.match((await api("GET", `/lectures/audio/${lecture._id}/quiz`, { token: await tokenFor("s@q.io") })).headers.get("cache-control"), /no-cache/);

    const other = await api("GET", `/lectures/audio/${lecture._id}/quiz`, { token: await tokenFor("sb@q.io") });
    assert.equal(other.status, 403);
    assert.deepEqual((await studentList())[0].quiz, { version: 1, questions: 3 });
  });
});

describe("A5 — attempts", () => {
  test("an attempt is graded by the server, and a forged score is ignored", async () => {
    // Answers: right (0), wrong (2 is right, sent 1), right (1)
    const r = await sync([{ ...attempt("attempt-0001", [0, 1, 1]), score: 3, total: 3 }]);
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.attempts, [{ attemptId: "attempt-0001", status: "saved", score: 2, total: 3 }]);
    const stored = await QuizAttempt.findOne({ attemptId: "attempt-0001" }).lean();
    assert.deepEqual(stored.correct, [true, false, true]);
    assert.equal(stored.first, true);
    assert.equal(String(stored.courseId), String(course._id));
  });

  test("an attempt sent twice is stored once", async () => {
    const r = await sync([attempt("attempt-0001", [0, 1, 1]), attempt("attempt-0001", [0, 1, 1])]);
    assert.deepEqual(r.data.attempts.map((a) => a.status), ["duplicate", "duplicate"]);
    assert.equal(r.data.attempts[0].score, 2);
    assert.equal(await QuizAttempt.countDocuments({ attemptId: "attempt-0001" }), 1);
  });

  test("attempts that don't fit are rejected", async () => {
    const r = await sync([
      attempt("attempt-short", [0, 1]), // wrong number of answers
      attempt("attempt-v9", [0, 1, 1], { version: 9 }), // no such version
      attempt("bad id!", [0, 1, 1]),
      attempt("attempt-range", [0, 1, 5]),
      attempt("attempt-other", [0], { lectureId: String(otherLecture._id) }), // another department
    ]);
    assert.deepEqual(r.data.attempts.map((a) => a.status), ["rejected", "rejected", "rejected", "rejected", "rejected"]);

    // Someone else's attempt id is not theirs to see
    const stolen = await sync([attempt("attempt-0001", [0, 2, 1])], "s2@q.io");
    assert.deepEqual(stolen.data.attempts, [{ attemptId: "attempt-0001", status: "rejected" }]);
    assert.equal(await QuizAttempt.countDocuments(), 1);
  });

  test("the earliest finished attempt is the first one, even when it arrives later", async () => {
    await sync([attempt("attempt-late", [0, 2, 1], { startedAt: "2026-12-02T10:00:00Z", finishedAt: "2026-12-02T10:05:00Z" })], "s2@q.io");
    assert.equal((await QuizAttempt.findOne({ attemptId: "attempt-late" })).first, true);
    await sync([attempt("attempt-early", [1, 1, 0], { startedAt: "2026-11-30T10:00:00Z", finishedAt: "2026-11-30T10:05:00Z" })], "s2@q.io");
    assert.equal((await QuizAttempt.findOne({ attemptId: "attempt-late" })).first, false);
    assert.equal((await QuizAttempt.findOne({ attemptId: "attempt-early" })).first, true);
  });

  test("a finish time in the future is clamped to now", async () => {
    await sync([attempt("attempt-future", [0, 2, 1], { finishedAt: "2099-01-01T00:00:00Z" })], "s2@q.io");
    const stored = await QuizAttempt.findOne({ attemptId: "attempt-future" }).lean();
    assert.ok(stored.finishedAt <= new Date());
  });

  test("lecture lists show the student's best score", async () => {
    assert.deepEqual((await studentList("s2@q.io"))[0].quiz.best, { score: 3, total: 3 });
    assert.deepEqual((await studentList())[0].quiz.best, { score: 2, total: 3 });
  });
});

describe("A5 — versions and visibility", () => {
  test("editing and publishing again makes version 2 without changing old scores", async () => {
    const draft = (await teacher("GET", "/draft")).data.draft;
    const edited = [{ ...draft[0], answer: 3 }, draft[1]]; // answer key changed, one question removed
    const r = await teacher("POST", "/publish", { questions: edited });
    assert.equal(r.status, 200);
    assert.equal(r.data.published.version, 2);
    assert.equal((await QuizAttempt.findOne({ attemptId: "attempt-0001" })).score, 2);

    // An attempt taken offline on version 1 is still graded with version 1
    const late = await sync([attempt("attempt-v1-late", [0, 2, 1])]);
    assert.deepEqual(late.data.attempts[0], { attemptId: "attempt-v1-late", status: "saved", score: 3, total: 3 });
    const v2 = await sync([attempt("attempt-v2", [3, 2], { version: 2 })]);
    assert.deepEqual(v2.data.attempts[0], { attemptId: "attempt-v2", status: "saved", score: 2, total: 2 });
  });

  test("a new AI draft replaces the draft, never the published version", async () => {
    const r = await teacher("POST", "/generate");
    assert.equal(r.status, 202);
    assert.equal(r.data.generating, true);
    const c = await claim(["generate_quiz"]);
    assert.equal((await AiJob.findById(c.data.job.id)).params.replace, true);
    await complete(c.data.job.id, { questions: [q("Brand new question")] });

    const draft = (await teacher("GET", "/draft")).data;
    assert.deepEqual(draft.draft.map((x) => x.text), ["Brand new question"]);
    assert.equal(draft.draftChanged, true);
    assert.equal(draft.published.version, 2);
    const student = await api("GET", `/lectures/audio/${lecture._id}/quiz`, { token: await tokenFor("s@q.io") });
    assert.equal(student.data.questions.length, 2);

    const teacherList = await api("GET", "/teacher/lectures", { token: await tokenFor("t@q.io") });
    const row = teacherList.data.lectures.find((l) => String(l._id) === String(lecture._id));
    assert.deepEqual(row.quiz, { status: "published", questions: 1, version: 2, draftChanged: true });
  });

  test("a hidden quiz disappears for students and comes back when shown", async () => {
    assert.equal((await teacher("POST", "/visibility", { hidden: true })).data.status, "hidden");
    assert.equal((await api("GET", `/lectures/audio/${lecture._id}/quiz`, { token: await tokenFor("s@q.io") })).status, 404);
    assert.equal((await studentList())[0].quiz, null);

    assert.equal((await teacher("POST", "/visibility", { hidden: false })).data.status, "published");
    assert.equal((await studentList())[0].quiz.version, 2);
  });

  test("publishing needs at least one question; a lecture without a transcript can't be drafted", async () => {
    const empty = await api("POST", `/lectures/video/${video._id}/quiz/publish`, { token: await tokenFor("t@q.io"), body: { questions: [] } });
    assert.equal(empty.status, 400);
    const gen = await api("POST", `/lectures/video/${video._id}/quiz/generate`, { token: await tokenFor("t@q.io") });
    assert.equal(gen.status, 409);
  });
});
