# AI worker benchmarks

How fast and how accurate the free, local transcription (whisper.cpp) is on real machines.
Used to choose the default model (see [design.md](design.md) §5.2 and §9).

**How to measure:** `cd worker && node scripts/benchmark.js <files> [--language hi|en]` (see [worker/README.md](../worker/README.md)).
It prints the real-time factor (processing time ÷ audio length; below 1 is faster than real time) and saves
transcripts to `worker/benchmark-out/` for a teacher to spot-check.

## Results

| Date | Machine | Model | Audio | Length | Real-time factor | Accuracy (spot check) |
|---|---|---|---|---|---|---|
| 2026-12-10 | Laptop, Intel i5-1335U, 8 threads, CPU only | base | English, synthetic (Windows TTS), Opus 24 kbps | 0:18 | **0.12** (1 h ≈ 7 min) | Word-perfect |

## Still to do (Phase 3 exit criterion)

Run the benchmark on **five real VEDA lectures** — 2 Hindi, 2 English, 1 Hinglish — with the
`small` model (and `medium` if the machine has 16 GB RAM), and add a row for each. Hindi accuracy has
**not** been measured yet: the test machine had no Hindi voice to generate test speech.

Things to note in the accuracy column: missed or wrong technical terms, Hindi words written in Latin
script, timing drift on long lectures.
