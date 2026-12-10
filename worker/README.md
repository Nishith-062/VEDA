# VEDA AI worker

Runs VEDA's AI jobs on a computer you control, with free, open-source tools — no paid APIs.

| Job | What it does | Tool |
|---|---|---|
| `transcribe` | Lecture audio/video → timestamped transcript (Hindi, English, …) | [whisper.cpp](https://github.com/ggml-org/whisper.cpp) |
| `transcode_audio` | Older lectures' audio → small Opus speech audio (≈ 10 MB/hour) | ffmpeg (bundled) |

The worker only makes **outgoing** HTTPS requests to the backend, so it works behind a home or college network with no port forwarding. Jobs wait in the backend's queue while the worker is off; switch it on whenever you can (a few hours a day is fine). See [`docs/design.md`](../docs/design.md) §5.2 for the design.

## Requirements

- **Node.js 22+**
- **RAM:** 8 GB minimum (with the `small` model); 16 GB for `medium`
- A few GB of disk for models and temporary files

## 1. Install

```bash
cd worker
npm install          # also downloads a bundled ffmpeg
cp .env.example .env # then edit .env (step 4)
```

## 2. Get whisper.cpp

**Windows:** download `whisper-bin-x64.zip` from the newest [whisper.cpp release](https://github.com/ggml-org/whisper.cpp/releases) that has files attached (they are under build tags like `b5454`). Unzip it into `worker/bin/`; the program is `bin/Release/whisper-cli.exe`.

**Linux / macOS:** build it (needs `git`, `cmake` and a C++ compiler):

```bash
git clone https://github.com/ggml-org/whisper.cpp
cmake -S whisper.cpp -B whisper.cpp/build
cmake --build whisper.cpp/build -j --config Release
# program: whisper.cpp/build/bin/whisper-cli
```

## 3. Download a model

Models are on [Hugging Face](https://huggingface.co/ggerganov/whisper.cpp/tree/main). Use a **multilingual** model (no `.en` in the name) so Hindi works.

| Model | File | Size | Use when |
|---|---|---|---|
| base | `ggml-base.bin` | ~148 MB | Old/slow PCs; English mostly fine, Hindi weaker |
| **small** | `ggml-small.bin` | ~488 MB | **Recommended default** on an 8 GB PC |
| medium | `ggml-medium.bin` | ~1.5 GB | 16 GB RAM; noticeably better Hindi |

```bash
mkdir -p models
curl -L -o models/ggml-small.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
```

## 4. Configure `.env`

```ini
BACKEND_URL=https://veda-bj5v.onrender.com     # your backend, no trailing slash
WORKER_TOKEN=<same value as WORKER_TOKEN in backend/.env>
WHISPER_BIN=./bin/Release/whisper-cli.exe     # Linux: ./whisper.cpp/build/bin/whisper-cli
WHISPER_MODEL=./models/ggml-small.bin
```

On the backend, set `WORKER_TOKEN` to the same long random string (generate one with
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Without it the worker API is off.

## 5. Run

```bash
npm start      # keeps running; checks for work every 30 s, backing off to 5 min when idle. Ctrl+C to stop.
npm run once   # processes everything queued, then exits
```

Output looks like:

```
VEDA worker "lab-pc-1" → https://veda-bj5v.onrender.com  [transcribe, transcode_audio]
▶ transcribe for audio lecture 6b1a… (attempt 1)
✔ transcribe done in 412s
```

To process lectures uploaded **before** the worker existed, run this once on the backend:

```bash
cd backend && npm run ai:backfill
```

### Run it automatically

- **Windows:** Task Scheduler → *Create Basic Task* → trigger "At log on" (or a daily time) → action *Start a program*: `node`, arguments `src\index.js --once`, start in: the `worker` folder.
- **Linux:** a cron entry such as `0 18 * * * cd /path/to/worker && node src/index.js --once >> worker.log 2>&1`.

### Free Google Colab instead of your own PC

Open [`colab/veda_worker.ipynb`](colab/veda_worker.ipynb) in [Google Colab](https://colab.research.google.com), choose *Runtime → Change runtime type → T4 GPU*, fill in the first cell and run all cells. It builds whisper.cpp with GPU support and runs `--once`. Free sessions are time-limited, so it suits catching up on a backlog.

## How it behaves

- **One job at a time.** Jobs are claimed with a 10-minute lease and a heartbeat every 2 minutes. If the worker crashes or is switched off mid-job, the backend gives the job to the next worker run (up to 3 attempts).
- **Nothing is kept.** Media is downloaded to a temp folder and deleted after each job.
- **Privacy:** lecture audio is processed on this machine only; no third-party AI service is called.

## Benchmark your machine

Before relying on it, time a few real lectures (ideally 2 Hindi, 2 English, 1 mixed):

```bash
node scripts/benchmark.js ./sample-lectures/*.mp3
```

It prints how long each took versus its length (real-time factor) and writes the transcripts to `benchmark-out/` so a teacher can spot-check accuracy. Record the results in [`docs/benchmarks.md`](../docs/benchmarks.md).

## Troubleshooting

| Message | Fix |
|---|---|
| `WHISPER_BIN not found` / `WHISPER_MODEL not found` | Check the paths in `.env` (relative paths are from the `worker` folder) |
| `WORKER_TOKEN was rejected` | Token differs from the backend's `WORKER_TOKEN` |
| `The AI worker API is disabled` | Set `WORKER_TOKEN` on the backend and redeploy |
| `Backend not reachable` | Free hosting may be asleep; the worker retries automatically |
| Slow transcription | Use a smaller model, or set `WHISPER_THREADS` to your CPU core count |

## Tests

```bash
npm test
```
