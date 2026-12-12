# AI worker benchmarks

How fast and how accurate the free, local AI is on real machines.
Used to choose the default models (see [design.md](design.md) §5.2 and §9).

## Transcription (whisper.cpp)

**How to measure:** `cd worker && node scripts/benchmark.js <files> [--language hi|en]` (see [worker/README.md](../worker/README.md)).
It prints the real-time factor (processing time ÷ audio length; below 1 is faster than real time) and saves
transcripts to `worker/benchmark-out/` for a teacher to spot-check.

| Date | Machine | Model | Audio | Length | Real-time factor | Accuracy (spot check) |
|---|---|---|---|---|---|---|
| 2026-12-10 | Laptop, Intel i5-1335U, 8 threads, CPU only | base | English, synthetic (Windows TTS), Opus 24 kbps | 0:18 | **0.12** (1 h ≈ 7 min) | Word-perfect |

## Slide timing (OCR + alignment)

Measured by uploading a lecture with automatic timing where the true slide changes are known, and comparing
the suggested start times.

| Date | Lecture | Slides | Suggested vs. true starts | Error |
|---|---|---|---|---|
| 2026-12-11 | Synthetic: rendered English slides + TTS narration per slide, whisper `base` | 3 | 0:00 / 0:12 / 0:24 vs. 0.0 / 12.7 / 24.4 s | ≤ **0.7 s** (target: median ≤ 10 s) |

Processing: OCR ≈ 0.2–0.3 s per slide after a one-off ~7 s start; alignment is instant.

## Notes (Ollama)

Not measured yet — the test machine couldn't download Ollama in reasonable time. To do: generate notes for the
benchmark lectures with `qwen2.5:3b` (8 GB) and a 7B model (16 GB) and have a teacher rate them
(correct? useful? right language?).

## Still to do

Run all three on **five real VEDA lectures** — 2 Hindi, 2 English, 1 Hinglish — with the whisper `small` model.
Hindi has **not** been measured for transcription, alignment or notes: the test machine had no Hindi voice to
generate test speech. Things to note: wrong technical terms, Hindi written in Latin script, timing drift on
long lectures, slides that are mostly diagrams, Hindi speech over English slides (expected to give weak timings).
