// A5 — checks for AI quiz questions (docs/design-learning-loop.md). The backend applies the
// same rules (minus grounding) when the teacher edits, so a question that passes here is
// accepted there.

import { tokenize } from "./align.js";

export const LIMITS = { text: 200, option: 100, explanation: 300 };
const ABOVE_RULE = /\b(all|none|both)\s+of\s+(the\s+)?(above|these|them)\b|उपरोक्त|उपर्युक्त|इनमें से (कोई|सभी|सब)|सभी विकल्प/i;

const clean = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const normalize = (text) => clean(text).normalize("NFC").toLowerCase();

// Is the correct option backed by the lecture? At least half of its content words must
// appear in the section's transcript. Options with no content words (a number, "DNA")
// must appear as they are.
export const isGrounded = (option, sectionText) => {
  const words = [...new Set(tokenize(option))];
  if (!words.length) return normalize(sectionText).includes(normalize(option));
  const known = new Set(tokenize(sectionText));
  return words.filter((w) => known.has(w)).length / words.length >= 0.5;
};

// What is wrong with a question { text, options[4], answer, explanation } (empty = fine).
export const questionProblems = (q, sectionText) => {
  const problems = [];
  if (!q.text) problems.push("no question text");
  if (q.text.length > LIMITS.text) problems.push("question too long");
  if (q.options.length !== 4) problems.push("needs 4 options");
  if (q.options.some((o) => !o)) problems.push("empty option");
  if (q.options.some((o) => o.length > LIMITS.option)) problems.push("option too long");
  if (new Set(q.options.map((o) => o.toLowerCase())).size !== q.options.length) problems.push("options repeat");
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) problems.push("answer must be 0-3");
  if (q.explanation.length > LIMITS.explanation) problems.push("explanation too long");
  if (q.options.some((o) => ABOVE_RULE.test(o))) problems.push('"all/none of the above"');
  if (sectionText !== undefined && q.options[q.answer] && !isGrounded(q.options[q.answer], sectionText)) {
    problems.push("answer not found in the lecture");
  }
  return problems;
};

// Builds a question from the model's output, where the correct answer comes first:
// { question, correct, wrong: [3], explanation }. Small models mislabel answer indexes
// often; naming the right answer separately avoids that.
export const fromModel = (out) => ({
  text: clean(out?.question),
  options: [clean(out?.correct), ...(Array.isArray(out?.wrong) ? out.wrong.map(clean) : [])],
  answer: 0,
  explanation: clean(out?.explanation),
});

// Small, seeded random numbers (mulberry32), so the same lecture always shuffles the same way.
const hash = (s) => {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
};
export const seededRandom = (seed) => {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Shuffles the options (Fisher–Yates) and moves `answer` with the right one.
export const shuffleOptions = (q, seed) => {
  const random = seededRandom(seed);
  const order = q.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
};

// Up to n items spread evenly from first to last.
export const pickSpread = (list, n) => {
  if (list.length <= n) return list;
  if (n <= 1) return list.slice(0, n);
  const picked = new Set();
  for (let i = 0; i < n; i++) picked.add(Math.round((i * (list.length - 1)) / (n - 1)));
  return [...picked].map((i) => list[i]);
};
