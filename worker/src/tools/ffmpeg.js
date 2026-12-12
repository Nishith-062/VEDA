import ffmpegStatic from "ffmpeg-static";
import { runProgram } from "./run.js";

const bin = () => process.env.FFMPEG_PATH || ffmpegStatic || "ffmpeg";

// 16 kHz mono 16-bit WAV: the input format whisper.cpp expects.
export const toWhisperWav = (input, output, opts) =>
  runProgram(bin(), ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", output], opts);

// Any image ffmpeg can read (slides are WebP) → PNG for OCR.
export const toPng = (input, output, opts) =>
  runProgram(bin(), ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-frames:v", "1", output], opts);

// Speech-optimised Opus/WebM — same settings as the backend (docs/design.md, L1).
export const toSpeechOpus = (input, output, opts) =>
  runProgram(
    bin(),
    ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-vn", "-ac", "1", "-c:a", "libopus", "-b:a", "24k",
      "-application", "voip", "-vbr", "constrained", "-f", "webm", output],
    opts
  );
