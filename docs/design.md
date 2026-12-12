# VEDA — Design: Free AI Features & Low-Bandwidth Roadmap

| | |
|---|---|
| **Status** | Phase 1 implemented (`feature/phase1-accounts`); Phase 2 implemented (`feature/phase2-platform`); Phase 3 implemented (`feature/ai-transcripts-offline-search`); Phase 4 implemented (`feature/ai-slide-timing-notes`). Open: real-lecture benchmarks (Hindi, LLM notes quality) |
| **Date** | 2026-12-10 |
| **Scope** | F1, F2, C1, C2, L1, A1, A2, A3, A4 (backlog listed in §11) |
| **Hard constraints** | ₹0 running cost · works on 2G · offline-first |

---

## 1. Summary

VEDA is a low-bandwidth, offline-first classroom platform. This document designs the next batch of work:

1. **Security & accounts** — close the open Admin signup (F1), make email verification links expire with a resend option (F2), and add forgot/reset password (C1).
2. **Platform** — let a teacher own more than one course (C2) and shrink lecture audio ~8× with a speech codec (L1).
3. **AI features that cost nothing** — lecture transcripts (A1), AI notes & summaries (A2), offline transcript search on the student's phone (A3), and automatic slide timing (A4).

All AI runs on a separate **AI worker** that uses free, open-source tools (whisper.cpp, Ollama, Tesseract) on a computer we control. The backend only queues jobs; students only ever download small text results.

---

## 2. Goals and non-goals

### Goals
- Every new feature runs on **free tiers and open-source software only**.
- Nothing new makes a student download more than it does today; most features make it **less**.
- Everything a student needs for a downloaded lecture (audio, slides, transcript, notes) works **with no network**.
- AI output that students see is **clearly labelled**, and anything graded or structural (slide timings) is **reviewed by the teacher** first.
- The app keeps working normally when the AI worker is switched off.

### Non-goals (this batch)
- Real-time AI (live chat assistants, live captions) — needs an always-on model we can't run for free.
- Running AI models on student devices — model downloads are far too large for 2G.
- Regional languages beyond Hindi and English — the design allows adding them later (§10).
- Quizzes, progress tracking, assignments, attendance — designed later; see backlog (§11). Quizzes and progress tracking are now designed in [design-learning-loop.md](design-learning-loop.md).

---

## 3. Constraints and design principles

### 3.1 Zero cost
| Need | Free option chosen |
|---|---|
| Speech-to-text | **whisper.cpp** (open source, CPU) |
| Text generation | **Ollama** + an open-weights model (3–8B parameters) |
| Slide text (OCR) | **Tesseract** with `eng` + `hin` language data |
| Audio transcoding | **ffmpeg** (already a backend dependency) |
| Compute for AI | Our own laptop / college lab PC; **Google Colab or Kaggle** free notebooks as fallback |
| Hosting, DB, media | Existing free tiers: Render, MongoDB Atlas, Cloudinary, LiveKit |

Free cloud AI APIs (free tiers of providers such as Groq or Google Gemini) are **off by default**: limits change without notice and lecture content would leave our infrastructure. The worker may support them later behind a config switch.

### 3.2 Bandwidth budgets
These are review gates — a design or PR that breaks one needs an explicit exception.

| Item | Budget |
|---|---|
| Lecture audio | ≤ 24 kbps (≈ 11 MB per hour) — see L1 |
| Transcript download | ≤ 60 KB gzipped per hour of audio |
| AI notes download | ≤ 10 KB per lecture |
| Any JSON API response | gzip-compressed; list endpoints paginated |
| New frontend JavaScript (all features combined) | ≤ 30 KB gzipped; no large libraries |
| Student device | never downloads an AI model |

### 3.3 Principles
1. **AI is asynchronous and optional.** Results appear when the worker has processed the job. No user flow blocks on AI.
2. **Fetch text on demand, cache forever.** Transcripts and notes are immutable once generated, so they are cached in the browser and in IndexedDB.
3. **Teacher in the loop.** AI suggestions that change what students learn from (slide timings) need teacher approval. Notes are shown with an "AI-generated" label and the teacher can edit or hide them.
4. **Graceful fallback.** Worker off → teacher enters slide timings manually; lecture has no transcript → search simply isn't offered for it.

---

## 4. Feature overview

| ID | Feature | Users | Depends on | Phase |
|---|---|---|---|---|
| F1 | Secure account creation (no public Admin signup) | All | C1 | 1 |
| F2 | Verification link expiry + resend | Students, Teachers | — | 1 |
| C1 | Forgot / reset / change password | All | — | 1 |
| C2 | Multiple courses per teacher | Teachers, Admins | — | 2 |
| L1 | Speech-optimised audio (Opus) | All | — | 2 |
| — | AI worker + job queue (infrastructure) | — | — | 3 |
| A1 | Lecture transcripts | Students | worker | 3 |
| A3 | Offline transcript search | Students | A1 | 3 |
| A4 | Automatic slide timing | Teachers | A1 | 4 |
| A2 | AI notes & summaries | Students | A1 (A4 helps) | 4 |

---

## 5. Architecture

### 5.1 System overview

```mermaid
flowchart LR
  T[Teacher browser] -->|upload audio + slides| B[Backend<br/>Express on Render]
  S[Student phone] -->|small gzipped JSON| B
  S -->|Opus audio, WebP slides| CL[(Cloudinary)]
  S --- IDB[(IndexedDB<br/>offline cache)]
  B -->|media| CL
  B -->|users, lectures,<br/>jobs, transcripts| DB[(MongoDB Atlas)]
  W[AI worker<br/>laptop / lab PC / Colab] -->|claim jobs, post results<br/>HTTPS + worker token| B
  W -->|download media| CL
  W --- WH[whisper.cpp]
  W --- OL[Ollama]
  W --- TS[Tesseract]
```

The backend never runs AI. It creates jobs, hands them to the worker over a small authenticated API, stores the results, and serves them to students.

### 5.2 AI worker and job queue

#### Why a pull-based worker
- The worker can run behind any home/college network (no public IP or open port needed) because it only makes outgoing HTTPS requests.
- It can be switched on for a few hours a day; jobs simply wait in the queue.
- The backend stays the only thing that talks to MongoDB, so database credentials never sit on a lab PC.

*Alternative considered:* worker connects to MongoDB directly. Simpler, but puts DB credentials on shared machines and duplicates validation logic. Rejected.

#### Job model — collection `ai_jobs`

```js
{
  _id: ObjectId,
  type: "transcode_audio" | "transcribe" | "align_slides" | "generate_notes",
  status: "queued" | "running" | "done" | "failed",
  lectureType: "audio" | "video",
  lectureId: ObjectId,
  params: { language: "auto" | "hi" | "en" },   // per-type options
  attempts: Number,          // incremented on each claim; max 3
  lockedBy: String | null,   // worker id
  lockedUntil: Date | null,  // lease expiry
  error: String | null,
  createdAt: Date, updatedAt: Date, finishedAt: Date | null
}
// indexes: { status: 1, type: 1, createdAt: 1 }, { lectureId: 1, type: 1 }
```

#### Lifecycle

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running: worker claims (lease 10 min)
  running --> running: heartbeat extends lease
  running --> done: complete
  running --> queued: retryable failure or lease expired (attempts < 3)
  running --> failed: permanent failure or attempts = 3
  done --> [*]
  failed --> queued: teacher clicks "Retry"
```

- **Claim** is a single atomic `findOneAndUpdate`: oldest job with `status: "queued"` *or* `status: "running"` with an expired lease, matching the worker's supported types → set `running`, `lockedBy`, `lockedUntil = now + 10 min`, `attempts + 1`.
- **Heartbeat** every 2 minutes extends the lease; long transcriptions don't get stolen.
- **Chaining** happens in the backend's *complete* handler, so the worker stays simple:
  - `transcribe` done → if the lecture is waiting for slide timings, enqueue `align_slides`; otherwise enqueue `generate_notes`.
  - `align_slides` done → enqueue `generate_notes`.
  - Notes are therefore generated exactly once, after the slide timings are known, so they can be grouped per slide.
- **Idempotency:** enqueuing checks for an existing `queued`/`running` job of the same type for the same lecture.

#### Worker API (new, `/api/worker/*`)

Authenticated with header `X-Worker-Token`, compared to `WORKER_TOKEN` env var using a constant-time comparison. Not reachable with user JWTs.

| Method & path | Body | Response |
|---|---|---|
| `POST /api/worker/jobs/claim` | `{ workerId, types: [...] }` | `200 { job, inputs }` or `204` when the queue is empty |
| `POST /api/worker/jobs/:id/heartbeat` | `{ workerId }` | `200` / `409` if the lease was lost |
| `POST /api/worker/jobs/:id/complete` | `{ workerId, result }` | `200` |
| `POST /api/worker/jobs/:id/fail` | `{ workerId, error, retryable }` | `200` |

`inputs` contains what the job needs (media URLs, slide image URLs, transcript for later steps) so the worker never queries anything else.

#### Worker program — new top-level folder `worker/`

```
worker/
├── package.json
├── .env.example          # BACKEND_URL, WORKER_TOKEN, WHISPER_MODEL, OLLAMA_MODEL, JOB_TYPES
├── src/
│   ├── index.js          # poll loop: claim → run → complete/fail, heartbeat timer
│   ├── api.js            # calls /api/worker/*
│   ├── jobs/             # transcodeAudio.js, transcribe.js, alignSlides.js, generateNotes.js
│   └── tools/            # ffmpeg.js, whisper.js, ollama.js, ocr.js (thin CLI/HTTP wrappers)
├── colab/veda_worker.ipynb   # installs tools and runs the worker inside a free notebook
└── README.md             # setup on Windows/Linux, model download, benchmarks
```

- Written in **Node.js** to match the rest of the codebase; heavy work is done by the native tools it calls.
- Poll interval: 30 s while jobs are found, backing off to 5 min when the queue is empty, so the worker barely touches the free Render instance when idle.
- One job at a time by default (`CONCURRENCY=1`) — a typical 8 GB machine can't hold Whisper and an LLM in memory together comfortably.

#### Hardware guidance (to confirm with the Phase 3 benchmark)

| Machine | Whisper model | LLM size | Notes |
|---|---|---|---|
| 8 GB RAM laptop, 4+ cores | `small` (≈ 466 MB) | 3–4B, 4-bit | Minimum supported |
| 16 GB RAM desktop | `medium` (≈ 1.5 GB) | 7–8B, 4-bit | Better Hindi accuracy |
| Colab/Kaggle free GPU | `medium` or larger | 7–8B | Session time limits; start manually |

The specific LLM is picked during Phase 3 by testing candidate small open models on five real VEDA lectures (§9). Target throughput: **1 hour of audio processed in ≤ 1 hour** on the minimum machine.

### 5.3 Recorded-lecture lifecycle

Audio lectures get a `status` field so AI-assisted uploads can wait for review:

```mermaid
stateDiagram-v2
  [*] --> published: teacher entered slide timings manually
  [*] --> processing: teacher chose "auto timing"
  processing --> review: align_slides done
  processing --> review: teacher clicks "enter timings myself"
  review --> published: teacher approves timings
```

- Students only see `published` lectures.
- **Backward compatible:** existing documents have no `status`; queries treat a missing status as `published`.

### 5.4 Cross-cutting changes

| Change | Why |
|---|---|
| `compression` middleware (gzip) on all JSON responses | Transcripts and lists shrink 3–4× on the wire |
| `express-rate-limit` on login, signup, resend, forgot/reset password; `app.set("trust proxy", 1)` for Render | Stops password guessing and email spam |
| Store **SHA-256 hashes** of email verification and reset tokens, never the raw token | A leaked database can't be used to verify or take over accounts |
| `passwordChangedAt` on users; `protectRoute` rejects JWTs issued before it | Resetting a password logs out every other session |
| `email.service.js` gets a provider-neutral interface (SendGrid today, SMTP via nodemailer as an option) | The email free tier may change (§10) |
| IndexedDB `VideoDB` → version 3: new `transcripts` and `notes` stores; lecture objects store `audioMime` | Offline transcript search and correct playback of Opus audio |
| `Cache-Control: public, max-age=31536000, immutable` on transcript/notes responses with a version in the URL | Generated text never changes, so phones fetch it once |

---

## 6. Feature designs

### F1 — Secure account creation

**Problem (current state)**
- Public signup accepts `role: "Admin"` and a client-supplied `college_id`, so anyone can become an admin of any college. This undermines the role checks added in the last refactor.
- The signup page has **no department picker**, but the backend requires a department for students — **student self-signup currently always fails**.
- Admin endpoints check the Admin role but not the college: an admin of college A can read or delete users of college B.

**Design**

1. **Public signup allows only `Student` and `Teacher`.** The backend rejects any other role with `400`.
2. **College and department come from the server, not the client.**
   - New public endpoint `GET /api/public/colleges` → `[{ _id, name, departments: [{ _id, name }] }]` (a few KB, cached for 1 hour).
   - Signup sends only `department_id`; the backend loads the department and sets `college_id` and `department_name` from it.
3. **Teachers need approval.** Teacher signups get `approvalStatus: "pending"`. Login returns `403 { code: "PENDING_APPROVAL" }` until an admin of that college approves.
   - `GET /api/admin/teachers/pending`, `POST /api/admin/teachers/:id/approve`, `POST /api/admin/teachers/:id/reject`.
   - Students created by public signup and all admin-created users are `approvalStatus: "approved"`.
4. **First admin via command line**, run on the server or locally against the database:
   ```
   npm run create-admin -- --email head@college.edu --name "Dr. Rao" --college "TechVille Institute"
   ```
   Creates the college if it doesn't exist, creates the admin with an unusable random password, and prints a **one-time set-password link** (the C1 reset flow) — no email dependency.
5. **Admins invite admins**: `POST /api/admin/admins { fullName, email }` creates an Admin in the inviter's own college and emails a set-password link (C1, 24-hour expiry).
6. **College scoping** for every admin action: the target department/user/course must have `college_id === req.user.college_id`, otherwise `404` (don't reveal that it exists).
7. **Clean-up script** `npm run audit-admins` lists every existing Admin with signup date so self-registered admins can be reviewed and removed.

**Data model**
```js
// User
approvalStatus: { type: String, enum: ["pending", "approved", "rejected"], default: "approved" }
```

**UI**
- Signup: role selector shows Student and Teacher only; College → Department dropdowns.
- Login: messages for `PENDING_APPROVAL` and `EMAIL_NOT_VERIFIED` (F2).
- Admin dashboard: "Pending teachers" card with Approve / Reject; "Invite admin" button.

**Acceptance criteria**
- `POST /api/user/signup` with `role: "Admin"` → 400.
- A signup with a forged `college_id` gets the college of its department instead.
- An admin can't read, create or delete anything in another college (404).
- A pending teacher can't log in; after approval they can.
- Student self-signup works end-to-end.

---

### F2 — Verification link expiry and resend

**Problem.** Links never expire (the expiry is stored but never checked), tokens are stored in plain text, and a user whose email never arrived has no way to get a new one — signing up again returns "already registered".

**Design**
- **Expiry: 24 hours** (was a nominal 15 minutes — too short for users on slow connections who open email later).
- **Token storage:** store `sha256(token)`; email contains the raw token.
  - *Transition:* on verify, look up the hash first, then the raw value (for links sent before this release), and honour expiry for both. Remove the fallback after 24 hours.
- **Verify endpoint** `GET /api/user/verify/:token`:
  - valid → `200`, mark verified, clear token.
  - expired → `410 { code: "TOKEN_EXPIRED" }`.
  - unknown → `400 { code: "TOKEN_INVALID" }`.
- **New** `POST /api/user/resend-verification { email }`:
  - Always returns the same `200 { message: "If an unverified account exists, we've sent a new link." }` — no account enumeration.
  - Sends only if the user exists, is unverified, and the last email was > 60 seconds ago (`verificationSentAt`).
  - IP rate limit: 5 requests / 15 minutes.
- **Signup with an existing unverified email** silently triggers a resend (same cooldown) and returns the normal signup message.
- **Login** for an unverified account (correct password) returns `403 { code: "EMAIL_NOT_VERIFIED" }`.

**Data model**
```js
// User (replace verificationToken contents with a hash)
verificationTokenHash: String,
verificationTokenExpires: Date,
verificationSentAt: Date,
```

**UI**
- Verify page: on `TOKEN_EXPIRED` / `TOKEN_INVALID`, show an email field and **Resend link** button.
- Login page: on `EMAIL_NOT_VERIFIED`, show "Resend verification email".
- Button disabled for 60 seconds after sending, with a countdown.

**Acceptance criteria**
- A link older than 24 hours returns 410 and does not verify.
- Resend for an unknown email returns the same 200 as for a real one.
- Two resends within 60 seconds send only one email.

---

### C1 — Forgot, reset and change password

**Problem.** There is no way to recover an account. F1 (admin invites, first admin) also needs a "set your password" link.

**Design**

| Endpoint | Behaviour |
|---|---|
| `POST /api/user/forgot-password { email }` | Always `200` with a generic message. If the user exists: create a random token, store `sha256` + 30-minute expiry, email `${CLIENT_URL}/reset-password/:token`. Cooldown 60 s per user; IP rate limit. |
| `POST /api/user/reset-password { token, password }` | Validate hash + expiry, single use. Set the bcrypt hash, `passwordChangedAt = now`, clear the token. Mark email verified (they proved inbox access). |
| `POST /api/user/change-password { currentPassword, newPassword }` | Logged-in users. Verifies the current password, sets the new one, updates `passwordChangedAt`, issues a fresh JWT cookie. |

- **Session invalidation:** `protectRoute` rejects a JWT whose `iat` is earlier than `passwordChangedAt` (both compared in seconds).
- **Password rule:** minimum 8 characters (currently 6, enforced only by the schema on a hash, i.e. not at all). Shared validator used by signup, reset, change and admin-created users.
- Invite links (F1) reuse this flow with a 24-hour expiry and a "Set your password" email template.

**Data model**
```js
// User
resetTokenHash: String,
resetTokenExpires: Date,
resetSentAt: Date,
passwordChangedAt: Date,
```

**UI:** "Forgot password?" link on login; `/forgot-password` and `/reset-password/:token` pages; "Change password" in the navbar menu.

**Acceptance criteria**
- A reset link works once and expires after 30 minutes.
- After a reset, an old JWT gets 401.
- Unknown emails get the same response as real ones.

---

### C2 — Multiple courses per teacher

**Problem.** `Course.faculty_id` has a **unique index**, so a teacher can teach only one course. Every upload and class-scheduling controller finds "the" course with `Course.findOne({ faculty_id })`.

**Design**
- Remove `unique: true` from `faculty_id`; add a normal index `{ faculty_id: 1 }`.
  - **Migration:** Mongoose does not drop existing indexes. New script `npm run migrate:drop-course-faculty-unique` runs `db.courses.dropIndex("faculty_id_1")` and recreates it non-unique.
- New endpoint `GET /api/teacher/courses` → the logged-in teacher's courses (id, name).
- These requests gain a required `course_id`:
  - `POST /api/lectures` (video), `POST /api/lectures/upload` (audio),
  - `POST /api/live-class`, `POST /api/Audioclass-live`.
  Each controller checks `Course.exists({ _id: course_id, faculty_id: req.user._id })` → otherwise `403`.
- **Compatibility:** if `course_id` is missing and the teacher has exactly one course, use it (old clients keep working). With several courses → `400 "Choose a course"`.
- **Also fixed in Phase 2:** the admin "Add course" dialog never sent a teacher, so course creation always failed; it now has a teacher picker. Department names are unique per college instead of globally (same `npm run migrate`).
- Admin "create course" already takes `faculty_id` — no change beyond college scoping (F1).

**UI:** Course dropdown on all four teacher forms, pre-selected when the teacher has one course. Teacher dashboard lists their courses.

**Acceptance criteria**
- An admin can assign two courses to one teacher.
- A teacher can't upload into another teacher's course (403).
- Existing single-course teachers see no change.

---

### L1 — Speech-optimised audio (Opus)

**Problem.** Lecture audio is stored as uploaded (typically MP3 at 128 kbps ≈ 57 MB per hour). On 2G this is the single biggest cost for students, and it fills the Cloudinary free tier.

**Design**
- **Codec:** Opus, mono, **24 kbps**, `-application voip`, in a WebM container. Speech at this rate stays clearly intelligible; ≈ 11 MB per hour (≈ 5× smaller than 128 kbps MP3; up to 8× vs. stereo uploads).
  ```
  ffmpeg -i input -vn -ac 1 -c:a libopus -b:a 24k -application voip output.webm
  ```
- **Where:** in the backend at upload time.
  - The audio upload switches from memory storage to **disk storage** (a 1-hour MP3 in RAM is risky on a 512 MB instance).
  - Transcoding runs before the Cloudinary upload. The upload request stays open; the teacher already waits for the upload today.
  - Upload size cap: 200 MB.
- **Existing lectures:** a `transcode_audio` worker job backfills them (same queue as AI jobs), replacing `audio` and keeping the old URL in `audioOriginal` until verified.
- **Player:** use the blob's real MIME type when playing offline copies (the player currently hardcodes `audio/mp3`). Store `audioMime` with each offline lecture.

**Compatibility risk — iOS Safari.** Android Chrome (most of our users) plays Opus/WebM. Older iOS Safari versions may not. Plan:
- The player checks `audio.canPlayType('audio/webm; codecs="opus"')`.
- If unsupported, it requests the fallback URL. **Decision needed (§10):** keep the original upload as fallback, or generate a small AAC fallback (≈ 48 kbps mono) only if analytics show meaningful iOS usage.

**Data model**
```js
// AudioLecture
audio: String,          // Opus/WebM URL (primary)
audioMime: String,      // "audio/webm; codecs=opus"
audioOriginal: String,  // fallback / pre-migration URL
audioBytes: Number,
```

**Implementation notes (Phase 2)**
- ffmpeg comes from the `ffmpeg-static` package, so hosts without a system ffmpeg work; `FFMPEG_PATH` overrides it. Encoder settings: `-ac 1 -c:a libopus -b:a 24k -application voip -vbr constrained`.
- Measured: a 2-minute speech-band test signal averages ≈ 22 kbps (≈ 10 MB per hour).
- Open question 3 (iOS) is still open, so the original upload is kept as `audioOriginal` by default; set `AUDIO_KEEP_ORIGINAL=false` to stop storing it.
- If transcoding fails, the original file is stored as the lecture audio, so uploads never fail because of it.
- Video duration now comes from Cloudinary's upload response instead of `ffprobe` (not bundled).

**Acceptance criteria**
- A new 60-minute upload is ≤ 12 MB.
- Downloaded lectures play offline on Android Chrome.
- Unsupported browsers fall back without an error.

---

### A1 — Lecture transcripts

**Problem.** Students on poor connections can't skim or search audio, and hearing-impaired students can't use it at all.

**Design**
- **Trigger:** every new audio or video lecture enqueues a `transcribe` job. Teachers pick the lecture language on the upload form: Hindi / English / Auto-detect (default Auto).
- **Worker steps**
  1. Download media from Cloudinary (video lectures: audio track only).
  2. `ffmpeg` → 16 kHz mono WAV (whisper.cpp input format).
  3. `whisper.cpp` with the chosen model and language, JSON output with segment timestamps.
  4. Post `{ language, model, segments: [{ start, end, text }] }` to `complete`.
- **Storage — collection `transcripts`**
  ```js
  {
    lectureType: "audio" | "video",
    lectureId: ObjectId,
    language: "hi" | "en",
    model: "whisper.cpp small",
    version: Number,                 // bumps on regeneration; part of the cache URL
    segments: [{ start: Number, end: Number, text: String }],
    wordCount: Number,
    createdAt: Date
  }
  // unique index { lectureType: 1, lectureId: 1 }
  ```
  Size check: one hour ≈ 8–10k words ≈ 60–120 KB UTF-8 (Devanagari is larger), ≈ 20–40 KB gzipped — inside budget.
- **API**
  - `GET /api/lectures/:type/:id/transcript?v=<version>` → segments (gzipped, immutable cache).
  - `GET /api/lectures/:type/:id/transcript.vtt` → WebVTT captions for the video player.
  - Lecture list responses gain `transcript: { status: "none" | "queued" | "ready" | "failed", version }` (no segments).
- **UI**
  - Audio player: **Transcript** tab — current segment highlighted as audio plays; tap a line to seek.
  - Video player: captions via `<track>` (off by default).
  - Download for offline includes the transcript (stored in IndexedDB `transcripts`).
  - Teacher's lecture list: transcript status with **Retry** on failure.
- **Hinglish** (mixed Hindi/English speech) is common; Whisper handles it imperfectly. Transcripts are labelled "Auto-generated — may contain mistakes".

**Implementation notes (Phase 3)**
- Transcripts are produced for **both** audio and video lectures. The transcript panel and offline search are built for audio lectures; video transcripts are downloaded with the video and found by offline search (tapping a result seeks the video in the Offline Library). Video **captions** (`<track>`) wait until there is an online video player; the WebVTT endpoint (`?format=vtt`) is ready for it.
- Results are uploaded by the worker as multipart (`result.json` + optional file), so large transcripts aren't limited by the JSON body size.
- Teachers choose the spoken language on both upload forms; their dashboard lists transcript status with **Retry** / **Make transcript** (the latter for lectures uploaded before Phase 3).
- `npm run ai:backfill` queues Opus conversion and transcripts for older lectures.
- First measurement: see [benchmarks.md](benchmarks.md).

**Acceptance criteria**
- A new lecture gets a transcript after the worker runs, without teacher action.
- Transcript download ≤ 60 KB gzipped per hour.
- The transcript is available offline after downloading the lecture.

---

### A3 — Offline transcript search

**Problem.** Finding "the part where the teacher explained photosynthesis" means scrubbing through audio — slow and data-hungry.

**Design — runs entirely on the phone, no AI at query time**
- **Index source:** transcripts already saved in IndexedDB (A1). Nothing extra is downloaded.
- **Normalisation:** Unicode NFC, lower-case, strip punctuation including the Devanagari danda (`।`, `॥`), collapse whitespace. Split on whitespace — works for both English and Hindi.
- **Matching:** every query word must appear within a window of 3 consecutive segments; rank by number of hits, then by closeness of the words. Implemented in-house (~2 KB); no search library needed.
- **Scope**
  - In the player: search the current lecture.
  - On the Offline Library page: search all downloaded lectures, results grouped by lecture.
- **Result:** snippet with the words highlighted + timestamp. Tap → open the lecture, seek audio, and show the matching slide (via slide `startTime`).
- **Online mode:** the same code runs on a transcript fetched from the API for lectures not downloaded.

**Out of scope (open question §10):** typing Hindi words in Latin letters ("prakash sanshleshan") to find Devanagari text.

**Acceptance criteria**
- Search works in airplane mode on downloaded lectures.
- Results appear in < 200 ms for 20 downloaded hour-long lectures on a low-end Android phone.
- Adds ≤ 5 KB gzipped to the bundle.

---

### A4 — Automatic slide timing

**Problem.** Teachers must type a timestamp for every slide as a JSON array (`[0, 11, '1:08', ...]`). It is slow, error-prone, and the main reason audio lectures are hard to create.

**Design**

*Teacher flow*
1. Upload audio + slides as today; the timestamps field becomes optional with a new choice: **"Time slides automatically"** (default) or **"I'll enter timings"**.
2. Automatic → lecture is saved with `status: "processing"`; jobs `transcribe` → `align_slides` run.
3. Teacher gets a push notification "Slide timings ready to review" → lecture is `review`.
4. **Review screen:** each slide thumbnail with its suggested start time, a confidence marker, and a play-from-here button. Teacher nudges times (±5 s buttons or type), then **Publish**.
5. If the worker hasn't run, the teacher can open the review screen anyway and enter timings manually.

*Worker algorithm (no LLM needed)*
1. **OCR** every slide image with Tesseract (`eng+hin`) → slide text. Drop very short/noisy tokens and common stop words.
2. **Similarity:** TF-IDF vectors over slide texts and transcript windows (each segment plus ±30 s of context); cosine similarity `sim[slide][segment]`.
3. **Monotonic alignment (dynamic programming):** assign each transcript segment to a slide so slide numbers never go backwards, maximising total similarity. Allowed moves: stay on the same slide, or advance by 1 (advancing by more carries a penalty, to cover skipped slides). Slide 1 starts at 0:00. Minimum slide duration 5 s.
4. **Start time** of each slide = start of its first assigned segment.
5. **Confidence** per slide = similarity margin over the runner-up. Slides with no readable text (diagrams, photos) are placed by interpolation and marked low-confidence.
6. Return `[{ slideNumber, startTime, confidence }]`.

*Known limitation:* a teacher speaking Hindi over English-text slides gives weak word overlap. Those slides come back low-confidence and are highlighted for review; a later improvement can add an LLM or transliteration-based match.

**Data model**
```js
// AudioLecture
status: { type: String, enum: ["processing", "review", "published"] },   // missing = published
language: { type: String, enum: ["auto", "hi", "en"], default: "auto" },
slides: [{ slideNumber, slideUrl, startTime, suggestedStartTime, confidence }],
```

**API**
- `POST /api/lectures/upload` — `timestamps` optional; `autoTiming: true|false`.
- `GET /api/lectures/audio/:id/review` (owner only) — slides with suggestions.
- `PUT /api/lectures/audio/:id/timings { startTimes: [...] }` then `POST /api/lectures/audio/:id/publish`.

**Evaluation.** Existing lectures already have teacher-entered timings — that is free ground truth. Target: **median error ≤ 10 s** per slide, and ≥ 80% of slides within 20 s, on the benchmark set.

**Implementation notes (Phase 4)**
- OCR uses **tesseract.js** (Tesseract compiled to WebAssembly) instead of the Tesseract program: nothing to install on the worker machine or Colab; English + Hindi data (~15 MB) is cached on first use. Slides are converted WebP → PNG with the bundled ffmpeg first.
- Similarity uses each segment's own words, smoothed with its neighbours (25%) — comparing ±15 s of context blurred the boundaries in testing.
- Until the AI suggests timings, the upload stores evenly spaced provisional timings, so a teacher can open the review screen and publish without waiting for the worker.
- Notes (A2) are generated **after publishing**, so they are grouped by the final slide timings; queued slide suggestions are cancelled on publish, and a late suggestion never changes a published lecture.
- First measurement: on a synthetic 3-slide lecture (TTS narration, rendered slides) every suggested slide start was within **0.7 s** of the true slide change — see [benchmarks.md](benchmarks.md).

**Acceptance criteria**
- A teacher can publish a lecture without typing any timestamps.
- Students never see a lecture in `processing` or `review`.

---

### A2 — AI notes and summaries

**Problem.** Revising from a one-hour recording is slow and needs data; students want something to read.

**Design**
- **Trigger:** `generate_notes` after transcription (after alignment when A4 is pending).
- **Map–reduce over the lecture** (small models have limited context windows):
  1. **Map:** split the transcript by slide (using slide timings) — or into ~1,500-word chunks for video lectures. For each part, ask the model for 2–5 short bullet points as JSON.
  2. **Reduce:** from all bullets, ask for a ≤ 150-word summary and 5–8 key points.
- **Model call:** Ollama HTTP API with JSON-schema-constrained output; the worker validates the shape and retries once on invalid output.
- **Prompt rules** (templates live in `worker/src/jobs/generateNotes.js`):
  - Use only information in the given text; don't add facts.
  - Write in the lecture's language (Hindi lectures → Hindi notes).
  - Short, plain sentences suitable for students.
- **Storage — collection `lecture_notes`**
  ```js
  {
    lectureType, lectureId, version, language, model,
    summary: String,
    keyPoints: [String],
    sections: [{ slideNumber, startTime, points: [String] }], // per slide (audio) or per ~1,500-word part (video)
    hidden: Boolean,          // teacher can hide
    editedByTeacher: Boolean,
    createdAt: Date
  }
  ```
- **Visibility:** published automatically with an **"AI-generated — may contain mistakes"** label. The teacher can edit or hide them from the lecture page. (Graded content such as future quizzes will require approval first — see A5 in the backlog.)
- **API:** `GET /api/lectures/:type/:id/notes?v=<version>` (≤ 10 KB, immutable cache); `PUT .../notes` and `POST .../notes/hide` for the owner.
- **UI:** **Notes** tab in the player (summary, key points, notes for the current slide); included in offline downloads.

**Risk:** small models write weaker Hindi. Phase 4 benchmark decides between generating Hindi directly or English-only notes for Hindi lectures until a better free model is available.

**Implementation notes (Phase 4)**
- Stored as `sections` (not `slideNotes`) so video lectures can use time-based parts with the same shape.
- The worker skips the model for slides with fewer than 8 spoken words, and skips notes jobs entirely (with a warning) when Ollama or the configured model isn't available.
- Teachers edit notes at `/teacher/lectures/:type/:id/notes`; edited notes are never overwritten by regeneration. Hiding bumps the version so students' cached copies refresh.
- Notes are saved with offline downloads (IndexedDB v4, `notes` store).
- Verified end-to-end with a stand-in that implements Ollama's API; **notes quality with a real model is not yet measured** (see benchmarks.md).

**Acceptance criteria**
- Notes are ≤ 10 KB and available offline.
- A teacher can hide or edit notes; students see the change on next sync.

---

## 7. Data model changes (summary)

| Collection | Change | Feature |
|---|---|---|
| `users` | `approvalStatus`; `verificationTokenHash`, `verificationSentAt`; `resetTokenHash`, `resetTokenExpires`, `resetSentAt`, `passwordChangedAt` | F1, F2, C1 |
| `courses` | drop unique index on `faculty_id` | C2 |
| `myLecturesCollection` (audio lectures) | `status`, `language`, `audioMime`, `audioOriginal`, `audioBytes`; slide `suggestedStartTime`, `confidence` | L1, A4 |
| `lectures` (video) | `language` | A1 |
| `ai_jobs` | new | worker |
| `transcripts` | new | A1 |
| `lecture_notes` | new | A2 |
| IndexedDB `VideoDB` v3 | new stores `transcripts`, `notes`; `audioMime` on lectures | L1, A1, A2, A3 |

All changes are additive except the C2 index drop. Missing fields keep today's behaviour.

## 8. API changes (summary)

| Method & path | Auth | Feature |
|---|---|---|
| `GET /api/public/colleges` | none | F1 |
| `GET /api/admin/teachers/pending`, `POST /api/admin/teachers/:id/approve`, `/reject` | Admin | F1 |
| `POST /api/admin/admins` | Admin | F1 |
| `POST /api/user/resend-verification` | none (rate-limited) | F2 |
| `POST /api/user/forgot-password`, `POST /api/user/reset-password` | none (rate-limited) | C1 |
| `POST /api/user/change-password` | logged in | C1 |
| `GET /api/teacher/courses` | Teacher | C2 |
| `course_id` added to 4 teacher upload/schedule endpoints | Teacher | C2 |
| `GET /api/lectures/:type/:id/transcript`, `.../transcript.vtt` | logged in | A1 |
| `GET /api/lectures/audio/:id/review`, `PUT .../timings`, `POST .../publish` | owning Teacher | A4 |
| `GET /api/lectures/:type/:id/notes`, `PUT .../notes`, `POST .../notes/hide` | logged in / owning Teacher | A2 |
| `POST /api/lectures/:type/:id/ai/retry` | owning Teacher | worker |
| `POST /api/worker/jobs/claim`, `/:id/heartbeat`, `/:id/complete`, `/:id/fail` | worker token | worker |

Changed behaviour: signup (F1), verify (F2 status codes), login (`403` codes `EMAIL_NOT_VERIFIED`, `PENDING_APPROVAL`).

---

## 9. Rollout plan

Each phase ships on its own branch and is usable on its own.

| Phase | Contents | Exit criteria |
|---|---|---|
| **1. Accounts** | Cross-cutting security (token hashing, rate limits, `passwordChangedAt`), C1, F2, F1 + scripts `create-admin`, `audit-admins` | Acceptance criteria of C1, F2, F1 pass; existing users unaffected; self-registered admins reviewed |
| **2. Platform** | C2 (+ index migration), L1 (new uploads), gzip `compression` | Two-course teacher works end-to-end; new 1-hour lecture ≤ 12 MB and plays offline |
| **3. AI foundation** | Job queue + worker API, `worker/` program, Colab notebook, **benchmark**, `transcode_audio` backfill, A1, A3 | Benchmark report committed; transcripts appear for new lectures; offline search works in airplane mode |
| **4. AI teaching aids** | A4 with review screen, A2 | Alignment meets the §A4 targets on the benchmark set; teacher can publish without typing timestamps; notes visible offline |

**Benchmark set (Phase 3):** five real lectures — two Hindi, two English, one Hinglish — with existing manual slide timings. Measured: transcription time and spot-checked accuracy per Whisper model; notes quality per candidate LLM (rated by a teacher); slide-alignment error. Results go in `docs/benchmarks.md` and decide the default models.

**Required environment variables (new)**
| Where | Variable |
|---|---|
| backend | `WORKER_TOKEN`, `EMAIL_PROVIDER` (+ SMTP settings if used) |
| worker | `BACKEND_URL`, `WORKER_TOKEN`, `WHISPER_MODEL`, `WHISPER_BIN`, `OLLAMA_URL`, `OLLAMA_MODEL`, `TESSERACT_BIN`, `JOB_TYPES`, `CONCURRENCY` |

### Testing strategy
- **Backend:** add a real test runner (`node:test`) with an in-memory MongoDB for integration tests of every new endpoint, including the negative cases in each feature's acceptance criteria. The stubbed HTTP tests used in the last refactor become the starting point.
- **Worker:** each job tested against a short sample clip and fixed slide images (golden files); the alignment algorithm unit-tested with synthetic transcripts.
- **Frontend:** offline flows checked manually in Chrome DevTools with "Slow 3G" and "Offline" throttling on a low-end Android device before each phase ships.

---

## 10. Risks and open questions

### Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Worker machine is rarely switched on | AI results arrive late | Every flow has a manual fallback; teacher sees queue status; Colab notebook as backup |
| Small models give weak Hindi notes | Low-quality notes | Benchmark before enabling; option to generate English notes; teacher can hide |
| Hinglish / accented speech lowers transcript accuracy | Search misses, odd notes | Larger Whisper model when hardware allows; "may contain mistakes" label |
| Hindi speech over English slides | Weak auto-alignment | Low-confidence slides flagged for review; manual timing always available |
| Opus not playable on some iOS versions | Those users can't play audio | `canPlayType` check + fallback URL |
| Email free tier changes or ends | Verification/reset emails stop | Provider-neutral email service; SMTP option |
| Free-tier storage limits (Atlas, Cloudinary) | Uploads fail | L1 shrinks audio; transcripts/notes are small; monitor usage monthly |
| Render free instance sleeps | First request after idle is slow; worker polls may wake it | Worker backs off to 5-minute polls when idle and runs only part of the day |

### Open questions
1. ~~**Teacher approval**~~ — **Decided:** teacher self-signup requires approval by an admin of the same college (implemented in Phase 1).
2. ~~**Student self-signup**~~ — **Decided:** kept; students pick their college and department at signup (implemented in Phase 1).
3. **iOS:** do we have iOS users? Decides whether L1 keeps the original audio or generates an AAC fallback.
4. **Notes visibility:** publish AI notes automatically with a label (proposed), or require teacher approval like quizzes?
5. **Who runs the worker,** on which machine, and roughly how many hours a day?
6. **Email provider:** stay on SendGrid or move to SMTP? Depends on its current free plan.
7. **Romanised Hindi search** (Latin-letter queries for Devanagari text) — wanted?
8. **Next languages** after Hindi and English — which ones, in what order?

---

## 11. Backlog (designed later)

A5, C6, A8 and L2 are now designed in [design-learning-loop.md](design-learning-loop.md) (Phases 5–8), together with course access checks (S1) and an in-app video page (V1).

| ID | Feature | Notes |
|---|---|---|
| A5 | AI quiz generator | Worker job like A2; **teacher approval required**; quizzes cached and answered offline, synced later |
| C6 | Progress tracking | Listening/watching %, completed lectures, quiz scores; offline events synced in batches |
| A8 | Learning insights for teachers | Aggregates from C6 + quiz results; no AI cost |
| L2 | Text-only mode | Slides + notes + transcript without audio, for the worst connections |
| L3 | Download queue | Resume broken downloads, Wi-Fi-only option, storage manager |
| C5 | Live class recording | Audio-only recording that becomes a recorded lecture (feeds A1/A2) |
| A6 | Live class summary | After C5: transcript + notes for students who missed the class |
| C3 | Assignments with offline submission | Background sync when back online |
| C4 | Attendance | From LiveKit join/leave events |
| C7 | Course announcements | Push to one course instead of every user |
| C8 | Live class Q&A | Raise hand / question queue over the LiveKit data channel |

---

## Appendix — Cost summary

| Component | Cost |
|---|---|
| whisper.cpp, Ollama + open model, Tesseract, ffmpeg | ₹0 (open source) |
| AI worker compute | ₹0 on own machine (electricity only) or free Colab/Kaggle sessions |
| Render, MongoDB Atlas, Cloudinary, LiveKit, email | ₹0 within free-tier limits |
| npm packages added (`compression`, `express-rate-limit`, `nodemailer`) | ₹0 (open source) |
| **Total** | **₹0 per month** |
