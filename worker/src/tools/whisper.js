import fs from "node:fs";
import path from "node:path";
import { runProgram } from "./run.js";

// Converts whisper.cpp's --output-json file into { language, model, segments }.
// Segment times come from "offsets" (milliseconds) and are returned in seconds.
export const parseWhisperJson = (json) => {
  const segments = (json.transcription || [])
    .map((s) => ({
      start: (s.offsets?.from ?? 0) / 1000,
      end: (s.offsets?.to ?? 0) / 1000,
      text: String(s.text || "").trim(),
    }))
    .filter((s) => s.text && !/^\[(BLANK_AUDIO|MUSIC|NOISE)\]$/i.test(s.text));
  return {
    language: json.result?.language || json.params?.language || null,
    model: `whisper.cpp ${json.model?.type || path.basename(json.params?.model || "")}`.trim(),
    segments,
  };
};

// Runs whisper.cpp on a 16 kHz WAV file. language: "auto" | "hi" | "en" | ...
export const transcribeWav = async (wavPath, { bin, model, threads, language = "auto", signal }) => {
  const outPrefix = wavPath.replace(/\.wav$/i, "");
  await runProgram(
    bin,
    ["-m", model, "-f", wavPath, "-l", language, "-t", String(threads), "-oj", "-of", outPrefix, "-np"],
    { signal }
  );
  const json = JSON.parse(fs.readFileSync(`${outPrefix}.json`, "utf8"));
  return parseWhisperJson(json);
};
