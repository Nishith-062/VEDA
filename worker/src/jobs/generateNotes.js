// A2: transcript (+ slide timings) → summary, key points and notes per slide or part,
// written by a local model through Ollama. Map–reduce, because small models have short
// context windows: short notes per section first, then a summary from those notes.

const WORDS_PER_PART = 1500; // video lectures (no slides) are split into parts of this size
const MAX_SECTION_CHARS = 6000;
const MAX_REDUCE_CHARS = 8000;

const LANGUAGE_NAMES = { hi: "Hindi (in Devanagari script)", en: "English" };

const SYSTEM =
  "You write study notes for school and college students from a teacher's lecture transcript. " +
  "Use only information that is in the transcript; never add facts. " +
  "Write short, plain sentences a student can revise from. The transcript was made automatically " +
  "and may contain recognition mistakes: ignore words that clearly don't fit.";

const pointsSchema = {
  type: "object",
  properties: { points: { type: "array", items: { type: "string" } } },
  required: ["points"],
};
const summarySchema = {
  type: "object",
  properties: {
    summary: { type: "string" },
    keyPoints: { type: "array", items: { type: "string" } },
  },
  required: ["summary", "keyPoints"],
};

const isStringList = (v) => Array.isArray(v) && v.every((x) => typeof x === "string");

// Audio lectures: one section per slide (speech between its start and the next slide's).
// Video lectures: consecutive parts of about WORDS_PER_PART words.
export const buildSections = (segments, slides) => {
  if (slides?.length) {
    const ordered = [...slides].sort((a, b) => a.startTime - b.startTime);
    return ordered.map((slide, i) => {
      const end = i + 1 < ordered.length ? ordered[i + 1].startTime : Infinity;
      const text = segments
        .filter((s) => s.start >= slide.startTime && s.start < end)
        .map((s) => s.text)
        .join(" ");
      return { slideNumber: slide.slideNumber, startTime: slide.startTime, text };
    });
  }
  const sections = [];
  let current = null;
  for (const s of segments) {
    if (!current || current.words >= WORDS_PER_PART) {
      current = { startTime: s.start, text: "", words: 0 };
      sections.push(current);
    }
    current.text += (current.text ? " " : "") + s.text;
    current.words += s.text.split(/\s+/).length;
  }
  return sections.map(({ startTime, text }) => ({ startTime, text }));
};

export default async function generateNotes({ inputs, config, tools, signal }) {
  const language = LANGUAGE_NAMES[inputs.language] || "the same language as the transcript";
  const ask = (prompt, schema, isValid) =>
    tools.chatJson({ url: config.ollamaUrl, model: config.ollamaModel, system: SYSTEM, prompt, schema, isValid, signal });

  const sections = buildSections(inputs.segments, inputs.lectureType === "audio" ? inputs.slides : null);
  const notes = [];
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    let points = [];
    if (s.text.trim().split(/\s+/).length >= 8) {
      const label = s.slideNumber ? `slide ${s.slideNumber}` : `part ${i + 1}`;
      const out = await ask(
        `Lecture: "${inputs.title}"\nTranscript of ${label}:\n"""${s.text.slice(0, MAX_SECTION_CHARS)}"""\n\n` +
          `Write 2 to 5 short bullet points covering what is taught here. Write them in ${language}. ` +
          `Return JSON: {"points": [...]}`,
        pointsSchema,
        (v) => isStringList(v?.points)
      );
      points = out.points.map((p) => p.trim()).filter(Boolean).slice(0, 5);
    }
    notes.push({ slideNumber: s.slideNumber, startTime: s.startTime, points });
  }

  const allPoints = notes.flatMap((n) => n.points).map((p) => `- ${p}`).join("\n");
  const source = allPoints || inputs.segments.map((s) => s.text).join(" ");
  const overview = await ask(
    `Lecture: "${inputs.title}"\nNotes from the whole lecture:\n"""${source.slice(0, MAX_REDUCE_CHARS)}"""\n\n` +
      `Write a summary of at most 120 words and 5 to 8 key points a student must remember. ` +
      `Write them in ${language}. Return JSON: {"summary": "...", "keyPoints": [...]}`,
    summarySchema,
    (v) => typeof v?.summary === "string" && v.summary.trim() && isStringList(v?.keyPoints)
  );

  return {
    result: {
      language: inputs.language,
      model: `ollama ${config.ollamaModel}`,
      summary: overview.summary.trim(),
      keyPoints: overview.keyPoints.map((p) => p.trim()).filter(Boolean).slice(0, 8),
      sections: notes,
    },
  };
}
