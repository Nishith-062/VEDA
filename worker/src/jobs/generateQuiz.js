// A5: lecture sections (transcript + note points) → up to 10 multiple-choice practice
// questions, written by a local model through Ollama. One question per section, so the
// questions cover the whole lecture; each one is checked (rules + grounding in the
// transcript), retried once, and dropped if it still fails. The teacher reviews the draft.

import { fromModel, questionProblems, shuffleOptions, pickSpread } from "../lib/quiz.js";

const MIN_WORDS = 40; // shorter parts don't have enough to ask about
const MAX_QUESTIONS = 10;
const MAX_CANDIDATES = 12; // sections tried, a few more than kept, since some get dropped
const MAX_SECTION_CHARS = 4000;

const LANGUAGE_NAMES = { hi: "Hindi (in Devanagari script)", en: "English" };

const SYSTEM =
  "You write multiple-choice practice questions for school and college students from a part of a " +
  "teacher's lecture transcript. Use only facts stated in the transcript. Ask about an important idea, " +
  "not a small detail. Wrong options must be believable but clearly wrong according to the transcript. " +
  'Never use "all of the above" or "none of the above". The transcript was made automatically and may ' +
  "contain recognition mistakes: ignore words that clearly don't fit.";

const schema = {
  type: "object",
  properties: {
    question: { type: "string" },
    correct: { type: "string" },
    wrong: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 3 },
    explanation: { type: "string" },
  },
  required: ["question", "correct", "wrong", "explanation"],
};

const isShape = (v) =>
  typeof v?.question === "string" &&
  typeof v?.correct === "string" &&
  Array.isArray(v?.wrong) &&
  v.wrong.length === 3 &&
  v.wrong.every((w) => typeof w === "string") &&
  typeof v?.explanation === "string";

const wordCount = (text) => text.split(/\s+/).filter(Boolean).length;

// Errors that mean "this answer was unusable" (as opposed to Ollama being down)
const isBadOutput = (err) => err instanceof SyntaxError || /wrong shape/.test(err.message);

export default async function generateQuiz({ job, inputs, config, tools, signal }) {
  const language = LANGUAGE_NAMES[inputs.language] || "the same language as the transcript";
  const eligible = (inputs.sections || []).filter((s) => wordCount(s.text || "") >= MIN_WORDS);
  const candidates = pickSpread(eligible, MAX_CANDIDATES);

  const ask = async (section, hint) => {
    const notes = section.points?.length ? `\nKey points of this part:\n${section.points.map((p) => `- ${p}`).join("\n")}\n` : "";
    const prompt =
      `Lecture: "${inputs.title}"\nTranscript of this part:\n"""${section.text.slice(0, MAX_SECTION_CHARS)}"""\n${notes}\n` +
      `Write ONE multiple-choice question about this part, in ${language}. ` +
      `Question at most 200 characters; each option at most 100 characters; explanation at most 300 characters, ` +
      `saying why the correct answer is right. ${hint}` +
      `Return JSON: {"question": "...", "correct": "the right answer", "wrong": ["...", "...", "..."], "explanation": "..."}`;
    try {
      return fromModel(
        await tools.chatJson({ url: config.ollamaUrl, model: config.ollamaModel, system: SYSTEM, prompt, schema, isValid: isShape, signal })
      );
    } catch (err) {
      if (isBadOutput(err)) return null;
      throw err;
    }
  };

  const questions = [];
  for (const [i, section] of candidates.entries()) {
    let q = await ask(section, "");
    let problems = q ? questionProblems(q, section.text) : ["unreadable answer"];
    if (problems.length) {
      q = await ask(section, `Your last attempt had these problems: ${problems.join(", ")}. Use words from the transcript for the correct answer. `);
      problems = q ? questionProblems(q, section.text) : ["unreadable answer"];
    }
    if (problems.length) continue;
    questions.push({
      ...shuffleOptions(q, `${job?.lectureId}:${i}`),
      ...(section.slideNumber != null ? { slideNumber: section.slideNumber } : {}),
      startTime: section.startTime,
    });
  }

  return {
    result: {
      language: inputs.language,
      model: `ollama ${config.ollamaModel}`,
      questions: pickSpread(questions, MAX_QUESTIONS),
    },
  };
}
