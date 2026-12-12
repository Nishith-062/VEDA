import { test } from "node:test";
import assert from "node:assert/strict";
import generateQuiz from "../src/jobs/generateQuiz.js";
import { questionProblems, isGrounded, shuffleOptions, pickSpread, fromModel } from "../src/lib/quiz.js";
import { loadConfig } from "../src/config.js";

const CELLS =
  "Cells are the basic unit of life. Every living thing is made of cells. The cell membrane surrounds the cell " +
  "and controls what enters and leaves. Inside, the nucleus stores DNA, which carries the instructions for " +
  "making proteins. Mitochondria release energy from food, so they are called the powerhouse of the cell.";
const good = { question: "What does the nucleus store?", correct: "DNA instructions", wrong: ["Water", "Sunlight", "Sugar"], explanation: "The nucleus stores DNA." };

test("quiz checks: rules for options, answer and 'all of the above'", () => {
  assert.deepEqual(questionProblems(fromModel(good), CELLS), []);
  assert.ok(questionProblems(fromModel({ ...good, wrong: ["Water", "water", "Sugar"] })).includes("options repeat"));
  assert.ok(questionProblems(fromModel({ ...good, wrong: ["Water", "Sugar"] })).includes("needs 4 options"));
  assert.ok(questionProblems(fromModel({ ...good, wrong: ["Water", "Sugar", "All of the above"] })).includes('"all/none of the above"'));
  assert.ok(questionProblems(fromModel({ ...good, wrong: ["क", "ख", "उपरोक्त सभी"] })).includes('"all/none of the above"'));
  assert.ok(questionProblems(fromModel({ ...good, question: "x".repeat(201) })).includes("question too long"));
});

test("grounding: the right answer must come from the lecture", () => {
  assert.ok(isGrounded("Mitochondria release energy", CELLS));
  assert.ok(isGrounded("DNA", CELLS), "short answers are matched as they are");
  assert.ok(!isGrounded("Chloroplasts capture sunlight", CELLS));
  assert.ok(isGrounded("कोशिका झिल्ली", "कोशिका के चारों ओर झिल्ली होती है"));
});

test("shuffling moves the answer with its option, the same way every time", () => {
  const q = { text: "Q", options: ["right", "a", "b", "c"], answer: 0, explanation: "" };
  const s = shuffleOptions(q, "lecture:1");
  assert.equal(s.options[s.answer], "right");
  assert.deepEqual(shuffleOptions(q, "lecture:1"), s);
  const positions = new Set(Array.from({ length: 40 }, (_, i) => shuffleOptions(q, `l:${i}`).answer));
  assert.ok(positions.size >= 3, "the right answer doesn't always land in the same place");
});

test("pickSpread keeps first and last and spreads the rest", () => {
  assert.deepEqual(pickSpread([1, 2, 3], 10), [1, 2, 3]);
  assert.deepEqual(pickSpread(Array.from({ length: 20 }, (_, i) => i), 5), [0, 5, 10, 14, 19]);
});

test("generate_quiz: one question per long enough section, retried once, bad ones dropped", async () => {
  const sections = [
    { slideNumber: 1, startTime: 0, text: CELLS, points: ["Cells are the unit of life"] },
    { slideNumber: 2, startTime: 30, text: "Short part with few words." },
    { slideNumber: 3, startTime: 60, text: CELLS + " Second part." },
    { slideNumber: 4, startTime: 90, text: CELLS + " Third part." },
  ];
  const prompts = [];
  const answers = [
    good, // section 1: fine
    { ...good, correct: "Chloroplasts make sugar" }, // section 3: made-up answer → retried
    { ...good, correct: "Mitochondria release energy" }, // …fixed on retry
    { ...good, wrong: ["Water", "Water", "Sugar"] }, // section 4: broken twice → dropped
    { ...good, wrong: ["Water", "Water", "Sugar"] },
  ];
  const tools = {
    chatJson: async ({ prompt, isValid }) => {
      prompts.push(prompt);
      const out = answers[prompts.length - 1];
      assert.ok(isValid(out));
      return out;
    },
  };
  const { result } = await generateQuiz({
    job: { lectureId: "abc" },
    inputs: { title: "Cells", language: "hi", sections },
    config: { ollamaUrl: "x", ollamaModel: "qwen" },
    tools,
  });

  assert.equal(prompts.length, 5, "the short section gets no call");
  assert.ok(prompts.every((p) => p.includes("Hindi")));
  assert.match(prompts[0], /Cells are the unit of life/, "note points are part of the prompt");
  assert.match(prompts[2], /answer not found in the lecture/, "the retry says what was wrong");
  assert.equal(result.questions.length, 2);
  assert.deepEqual(result.questions.map((q) => [q.slideNumber, q.startTime]), [[1, 0], [3, 60]]);
  assert.equal(result.questions[0].options[result.questions[0].answer], "DNA instructions");
  assert.equal(result.questions[1].options[result.questions[1].answer], "Mitochondria release energy");
  assert.equal(result.model, "ollama qwen");
});

test("generate_quiz: an unreadable answer is dropped, but Ollama being down fails the job", async () => {
  const sections = [{ startTime: 0, text: CELLS }];
  const bad = { chatJson: async () => { throw new Error("Model returned JSON in the wrong shape"); } };
  const { result } = await generateQuiz({ inputs: { title: "T", sections }, config: {}, tools: bad });
  assert.deepEqual(result.questions, []);

  const down = { chatJson: async () => { throw new Error("Ollama 500: model not found"); } };
  await assert.rejects(generateQuiz({ inputs: { title: "T", sections }, config: {}, tools: down }), /Ollama 500/);
});

test("generate_quiz: at most 10 questions, spread across the lecture", async () => {
  const sections = Array.from({ length: 30 }, (_, i) => ({ startTime: i * 60, text: CELLS }));
  let calls = 0;
  const tools = { chatJson: async () => (calls++, good) };
  const { result } = await generateQuiz({ job: { lectureId: "x" }, inputs: { title: "T", sections }, config: {}, tools });
  assert.equal(calls, 12, "12 sections tried");
  assert.equal(result.questions.length, 10);
  assert.equal(result.questions[0].startTime, 0);
  assert.equal(result.questions.at(-1).startTime, 29 * 60);
});

test("config: quiz drafts are on by default and need OLLAMA_MODEL", () => {
  const { config, problems } = loadConfig({ BACKEND_URL: "http://b", WORKER_TOKEN: "t", JOB_TYPES: "generate_quiz" });
  assert.deepEqual(config.jobTypes, ["generate_quiz"]);
  assert.match(problems.join(), /OLLAMA_MODEL is not set \(needed for generate_quiz/);
  assert.ok(loadConfig({}).config.jobTypes.includes("generate_quiz"));
});
