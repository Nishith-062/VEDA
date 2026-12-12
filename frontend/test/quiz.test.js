import { test } from "node:test";
import assert from "node:assert/strict";
import { questionErrors, canPublish, gradeAnswers, betterResult, toAttemptItem, partPath, blankQuestion, newAttemptId } from "../src/lib/quiz.js";

const good = { text: "What stores DNA?", options: ["Nucleus", "Membrane", "Wall", "Ribosome"], answer: 0, explanation: "The nucleus." };

test("question rules match the backend's codes", () => {
  assert.deepEqual(questionErrors(good), []);
  assert.deepEqual(questionErrors({ ...good, text: " " }), ["text"]);
  assert.ok(questionErrors({ ...good, options: ["A", "a ", "B", "C"] }).includes("duplicate"));
  assert.ok(questionErrors({ ...good, options: ["A", "", "B", "C"] }).includes("optionEmpty"));
  assert.ok(questionErrors({ ...good, answer: null }).includes("answer"));
  assert.ok(questionErrors({ ...good, options: ["A", "B", "C", "None of the above"] }).includes("aboveRule"));
  assert.ok(questionErrors({ ...good, explanation: "x".repeat(301) }).includes("explanationLong"));
  assert.ok(questionErrors(blankQuestion()).includes("text"));
});

test("publishing needs at least one question and all of them valid", () => {
  assert.equal(canPublish([]), false);
  assert.equal(canPublish([good]), true);
  assert.equal(canPublish([good, { ...good, answer: 9 }]), false);
});

test("grading, best result and the sync item", () => {
  const questions = [good, { ...good, answer: 2 }];
  assert.deepEqual(gradeAnswers(questions, [0, 1]), { correct: [true, false], score: 1, total: 2 });
  assert.deepEqual(gradeAnswers(questions, [0, null]).score, 1);
  assert.deepEqual(betterResult({ score: 1, total: 2 }, { score: 3, total: 4 }), { score: 3, total: 4 });
  assert.deepEqual(betterResult({ score: 2, total: 2 }, { score: 3, total: 4 }), { score: 2, total: 2 });
  assert.deepEqual(betterResult(null, { score: 0, total: 4 }), { score: 0, total: 4 });
  assert.equal(betterResult(null, undefined), null);

  const record = { id: "u-1", userId: "x", lectureType: "audio", lectureId: "L", version: 2, answers: [0, 1], startedAt: "s", finishedAt: "f", score: 1, total: 2 };
  assert.deepEqual(toAttemptItem(record), { attemptId: "u-1", lectureType: "audio", lectureId: "L", version: 2, answers: [0, 1], startedAt: "s", finishedAt: "f" });
  assert.match(newAttemptId(), /^[A-Za-z0-9-]{8,64}$/);
});

test("'Listen to this part' opens the lecture at the question's time", () => {
  assert.equal(partPath("audio", "L1", 65.7), "/student/Audiolecture/L1?t=65");
  assert.equal(partPath("video", "V1", 0), "/student/video/V1?t=1");
  assert.equal(partPath("video", "V1", undefined), "/student/video/V1");
});
