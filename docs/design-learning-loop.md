# VEDA — Design: Learning Loop (progress, quizzes, insights, text-only mode)

| | |
|---|---|
| **Status** | Phase 5 implemented (`feature/progress-tracking`): S1, C6, V1. Phase 6 implemented (`feature/text-only-mode`): L2. Phases 7–8 not started |
| **Date** | 2026-12-12 |
| **Scope** | S1, C6, V1, L2, A5, A8 (from the backlog in [design.md §11](design.md#11-backlog-designed-later)) |
| **Builds on** | [design.md](design.md) Phases 1–4: AI worker, transcripts (A1), notes (A2), slide timing (A4), IndexedDB offline store |
| **Hard constraints** | ₹0 running cost · works on 2G · offline-first (unchanged) |

---

## 1. Summary

Phases 1–4 made lectures easier to create and easier to revise from. This batch helps students **learn from** lectures and shows teachers **who is learning**:

| ID | Feature | One line |
|---|---|---|
| **S1** | Course access checks | Only students of a course's department (and its teacher) can read its lectures, notes, transcripts, quizzes and progress. Fixes a gap that exists today. |
| **C6** | Progress tracking | How much of each lecture a student has really heard, where they stopped, and what they have completed. Recorded offline, synced in small batches. |
| **V1** | In-app video page | Videos play inside VEDA instead of a new browser tab, so progress, notes and the transcript work for videos too. |
| **L2** | Text-only mode | Study a lecture from slides + notes + transcript without downloading the audio: about 60 KB per hour instead of 11 MB. |
| **A5** | AI practice quizzes | The worker drafts multiple-choice questions from each lecture. The teacher approves them. Students answer offline and get instant feedback that links back to the right moment in the lecture. |
| **A8** | Teacher insights | Per course and per lecture: who has started or finished, where students stop listening, which questions they get wrong. No AI involved. |

Together they close a loop: **listen or read → practise → see what you missed → go back to that part**. The teacher sees the same loop from the other side.

---

## 2. Goals and non-goals

### Goals
- Everything a student does (listening, reading, quizzes) **works with no network** and syncs later without losing or double-counting anything.
- Syncing costs **less than 2 KB per request** and never runs while offline.
- Quizzes are **never shown to students before a teacher approves them**.
- A teacher can find students who need help in under a minute.
- No new paid services and no new large frontend libraries. Charts are plain SVG.

### Non-goals (this batch)
- **Graded exams.** Quizzes are for practice. Their answer key is on the student's phone so feedback works offline (§6.5), which means scores are indicators, not marks.
- Assignments, attendance, announcements and live-class Q&A (C3, C4, C7, C8) stay in the backlog.
- Insights at college level for admins. A later batch can add these on the same data.
- Progress for **live** classes. Only recorded lectures are covered.

---

## 3. Current state (what this design changes)

| Area | Today | Problem |
|---|---|---|
| Access control | `GET /api/lectures/audio/:id`, transcripts and notes need only a login. `GET /api/lectures` and `GET /api/lectures/audio` need **no login**. Student lecture lists accept any `courseId`. | Any user can read any college's lectures. Progress and quiz data would inherit the hole. |
| Course membership | Students see every course in their department (`Course.department_id === user.department_id`). There is no enrolment. | Not a problem. This design keeps "department = class list". |
| Video playback | Online videos open the Cloudinary URL in a new tab. Downloaded videos play on the Offline Downloads page. | Nothing can be tracked, and notes and transcripts aren't shown next to online videos. |
| Downloads | All or nothing: the full audio or video file. | On 2G, a 1-hour lecture (~11 MB) is often impossible to download. |
| Sessions | JWT in an `httpOnly` cookie (`sameSite: none`) plus an optional Bearer header. | A request sent while the page closes (`fetch` with `keepalive`) can carry the cookie, which the sync design relies on. |

---

## 4. Bandwidth budgets (additions to design.md §3.2)

| Item | Budget |
|---|---|
| Progress sync request | ≤ 2 KB up and down; at most one every 2 minutes while playing online; none while offline |
| Progress for a lecture list | ≤ 40 bytes per lecture, embedded in the existing list response (no extra request) |
| Quiz download | ≤ 8 KB gzipped per lecture |
| Quiz attempt upload | ≤ 1 KB |
| Text-only lecture download | ≤ 100 KB per hour of lecture, without slide images |
| Teacher insights page | ≤ 30 KB per request |
| New frontend JavaScript (whole batch) | ≤ 25 KB gzipped; no chart or state-sync libraries |

---

## 5. Architecture

### 5.1 Offline-first sync

Everything a student does is written to **IndexedDB first**. A small sync module sends it to the backend when it can. There is one sync endpoint, so one request carries progress *and* quiz attempts.

```mermaid
sequenceDiagram
  participant P as Player / quiz (page)
  participant I as IndexedDB
  participant S as Sync module
  participant B as Backend
  P->>I: record heard buckets, position, attempts (always)
  Note over S: triggers: app start, "online" event,<br/>every 2 min while playing online,<br/>pause / ended, page hidden (keepalive)
  S->>I: read dirty progress + outbox attempts
  S->>B: POST /api/students/sync (≤ 50 items)
  B->>B: merge progress, grade + store attempts (idempotent)
  B-->>S: merged progress, attempt receipts
  S->>I: store merged state, clear sent attempts
```

**Data types.** There are two kinds of data, and each has a merge rule that is safe to apply more than once and in any order:

| Kind | Example | Rule |
|---|---|---|
| **State** that grows | which parts of a lecture were heard | Merge by OR-ing bitmaps (§6.2): order doesn't matter, and repeating it changes nothing |
| **State** that is replaced | where to resume | Last writer wins, using the client's timestamp |
| **Events** | a quiz attempt | Client-generated UUID; the server ignores an id it already has |

So a student can study on two phones, sync twice after a timeout, or come online after a week, and the result is still correct.

**Triggers.** The in-page triggers in the diagram always work. Where the browser supports **Background Sync** (Chrome on Android), the service worker also registers a `veda-sync` tag and sends the same request from the worker using the session cookie. This is an extra, not something the design depends on. *(Phase 5 ships the in-page triggers and the page-hide `keepalive` request only; Background Sync is left for later.)*

**Failure handling.**
- A sync that fails (offline, timeout, or the Render instance waking up) keeps the data marked dirty and retries with backoff: 30 s, 2 min, 10 min.
- Nothing is ever removed from IndexedDB until the server has acknowledged it.
- The app calls `navigator.storage.persist()` once, so the browser is less likely to evict unsynced data.

### 5.2 New and changed storage

**MongoDB**

| Collection | New / changed | Feature |
|---|---|---|
| `lecture_progress` | new | C6 |
| `quizzes` | new | A5 |
| `quiz_versions` | new (immutable snapshots of published quizzes) | A5 |
| `quiz_attempts` | new | A5 |
| `ai_jobs` | `type` enum gains `generate_quiz` | A5 |
| `myLecturesCollection` (audio) | `slideBytes` (total size of the slide images, for download estimates) | L2 |

**IndexedDB `VideoDB` → version 5**

| Store | New / changed | Feature |
|---|---|---|
| `progress` | new; key `<type>:<lectureId>` | C6 |
| `outbox` | new; key = attempt UUID | A5 |
| `quizzes` | new; key `<type>:<lectureId>` | A5 |
| `audiolecture`, `videos` | records gain `parts: { media: bool, slides: bool }` | L2 |

All changes are additive. Existing records without `parts` are treated as full downloads.

---

## 6. Feature designs

### S1 — Course access checks

**Problem.** See §3. Progress and quiz answers are personal data, and quiz answer keys must stay inside a course. The existing holes have to be closed before any of that is stored.

**Design.** Add one service function, `backend/src/services/access.service.js`:

```js
// Can this user read this course's content?
canViewCourse(user, course)
//   Student → course.department_id equals user.department_id
//   Teacher → course.faculty_id equals user._id
//   Admin   → course.college_id equals user.college_id
// lectureCourse(lectureType, lectureId) → the lecture's course (one indexed lookup)
```

Apply it to:

| Endpoint | Change |
|---|---|
| `GET /api/student/courses/:courseId/lectures`, `/audiocourses/:courseId/lectures` | `403` if the student can't view the course |
| `GET /api/lectures/audio/:id` | Login required, plus the course check |
| `GET /api/lectures/:type/:id/transcript`, `/notes` | Course check (the teacher-only routes already check ownership) |
| `GET /api/lectures`, `GET /api/lectures/audio` (open lists) | **Removed.** The frontend doesn't call them; students use the per-course endpoints |
| All new endpoints in this batch | Course check |

Unpublished audio lectures (`processing` and `review`) stay visible only to their teacher, as today.

**Acceptance criteria**
- A student from department A gets `403` for a lecture, transcript, notes or quiz of department B.
- Calling an old lecture list endpoint without logging in returns `404`.
- Existing student, teacher and offline flows are unchanged (covered by the existing tests).

---

### C6 — Progress tracking

**Problem.** Students lose their place, can't see what they've finished, and teachers can't tell who is keeping up.

#### 6.2 What is recorded

Each lecture's timeline is split into **10-second buckets**. A bucket counts as *heard* once the student has played **at least 5 seconds** of it at normal progression. Seeking past a bucket doesn't count, and neither do a few seconds of scrubbing.

- Stored as a **bitmap**: 1 hour = 360 bits = 45 bytes (60 characters in base64).
- Heard-OR-not is all that is kept. Replays are not counted; that is enough for completion and drop-off charts.

Per student, per lecture:

```js
// collection lecture_progress
{
  userId, courseId, lectureType: "audio" | "video", lectureId,
  duration: Number,          // seconds; the largest value any device reported
  heard: Buffer,             // bitmap, 1 bit per 10 s bucket
  heardSeconds: Number,      // derived: set bits × 10 (capped at duration)
  lastPosition: Number,      // seconds, for "continue where you left off"
  positionAt: Date,          // client time of lastPosition (last writer wins)
  completedAt: Date | null,  // set once, never cleared
  completedVia: "listen" | "text" | null,
  updatedAt: Date
}
// indexes: unique { userId, lectureType, lectureId }; { courseId, lectureId }
```

**Completed** means `heardSeconds ≥ 90%` of `duration` (`via: "listen"`), or reaching the last section in text-only mode (`via: "text"`, L2).

**Merge rules** (server and client use the same functions):

| Field | Rule |
|---|---|
| `heard` | bitwise OR (shorter bitmap padded with zeros) |
| `duration` | max |
| `lastPosition`, `positionAt` | keep the pair with the later `positionAt`; a time in the future is clamped to server time |
| `completedAt` | earliest non-null |

#### Client
- New `frontend/src/lib/progress.js`. These are pure functions, unit-tested: `markPlayed(state, fromSec, toSec)`, `mergeProgress(a, b)`, `encode` / `decode` (base64 ↔ `Uint8Array`), `heardPercent`.
- The audio player and the new video page (V1) call `markPlayed` from `timeupdate` when the time moved forward by less than 2 s since the last event (normal playback, not a seek), then write to IndexedDB at most every 10 s.
- **Resume.** Opening a lecture with `lastPosition > 30 s` and not completed shows "Continue from 12:40?". Tapping it seeks; otherwise playback starts at 0.

#### Sync API

```
POST /api/students/sync
{
  progress: [{ lectureType, lectureId, duration, heard: "<base64>", lastPosition, positionAt, completed?: "text" }],
  attempts: [ ... ]   // A5; empty until Phase 7
}
→ 200 {
  progress: [{ lectureType, lectureId, heard, heardPercent, lastPosition, positionAt, completedAt }],
  attempts: [ ... ]
}
```
- At most 50 progress items per request. The client sends more in further requests.
- Items for lectures the student can't access (S1) are dropped and listed in `rejected`, so a forged item can't create data.
- The client stores the merged result by OR-ing it with anything recorded while the request was in flight.

**Reading progress back.** Existing student list responses gain a compact `progress` field per lecture: `{ p: heardPercent, pos: lastPosition, done: bool }`. A new phone gets everything from the lists it already loads, with no extra request.

#### Student UI
- A thin progress bar on each lecture card, and a ✓ once completed.
- On each course card: "4 of 10 lectures done".
- On the dashboard: **"Continue: <lecture> — 12:40"**, the most recently played incomplete lecture, taken from IndexedDB (works offline).

**Implementation notes (Phase 5)**
- Device records carry the student's `userId`, and only the logged-in student's records are synced or shown, so two students sharing a phone never mix up their progress.
- The player saves to IndexedDB at most every 10 s, and immediately on pause, end and leaving the page. Saves and sync replies are merged in one IndexedDB transaction, so neither overwrites the other.
- The page-hide request is sent from a list kept in memory, because there may be no time left for an IndexedDB read. Records stay "unsent" until a normal sync confirms them.
- The server uses the lecture's own `duration` when it knows it. A duration sent by the phone is only used for lectures that don't have one, so a forged short duration can't complete a lecture.
- Two devices syncing the same lecture at the same moment are handled with a revision number on each record (read, merge, write if unchanged, else retry).
- IndexedDB v5 also creates the empty `outbox` and `quizzes` stores for Phase 7, to avoid another version upgrade later.
- The student lecture list endpoints are now **Student-only**; only the student pages call them.
- Course cards show "N of M lectures done" from a `progress: { done, total }` field added to `GET /api/students/courses`. Lectures still in review don't count.
- Fixed while here: downloaded videos were saved with random ids (the page read `video.id`, but the API sends `_id`), so their transcript and notes never matched. New downloads use the lecture id. Older downloads still play.
- Verified end-to-end in Chrome: a lecture downloaded and played in airplane mode was recorded on the phone and reached the server as completed when the connection came back (26/26 checks).

**Acceptance criteria**
- Listening offline for 10 minutes, then going online, shows ~10 minutes heard on the server within one sync.
- Skipping to the end does **not** mark a lecture complete.
- Two devices that each heard different halves of a lecture merge to "completed".
- Sending the same sync request twice changes nothing.

---

### V1 — In-app video page

**Problem.** Online videos open in a new tab (`window.open(video.url)`), so VEDA can't track them, show notes or the transcript, or show captions. Captions were deferred in Phase 3 for exactly this reason.

**Design**
- New route `/student/video/:id` with a native `<video preload="metadata">`. There's no player library.
- It reuses the existing `TranscriptPanel`, `NotesPanel` and the progress hooks from C6. Captions are a `<track>`, shown only when a transcript exists. *(Phase 5: the captions file is built on the phone from the transcript the page already has, instead of fetching `?format=vtt`. That saves a download, works offline, and avoids sending login cookies to a cross-site caption request.)*
- Notes follow the video by time: the panel shows the notes section whose `startTime` was passed most recently.
- Downloaded videos play on the same page from the IndexedDB blob, so online and offline viewing behave the same.
- The "Watch" button on `CourseLectures` links here instead of opening a new tab.

**Acceptance criteria:** a video watched online or offline records progress and shows notes and captions when available.

---

### L2 — Text-only mode

**Problem.** On 2G, a full lecture download (~11 MB per hour of audio, far more for video) often fails. But students can learn a lot from slides, notes and the transcript, which are tiny by comparison.

**Design**

*Download choices.* The download button becomes a small menu with the size of each option worked out before downloading:

| Option | Contains | Typical size (1 h audio lecture) |
|---|---|---|
| **Full** | audio or video + slides + transcript + notes | ~11 MB (audio) |
| **Slides + text** | slides + transcript + notes | ~1–2 MB |
| **Text only** | transcript + notes | ~60 KB |

- Sizes come from `audioBytes` (Phase 2), the new `slideBytes`, and the transcript and notes versions. Older lectures without `slideBytes` show "about" estimates; a backfill script fills them in with `HEAD` requests to Cloudinary.
- When the browser reports a slow connection (`navigator.connection.saveData`, or `effectiveType` of `2g` / `slow-2g`), **Text only is preselected**. Otherwise **Full** is.
- A lecture saved without media can be upgraded later ("Add audio"). The record's `parts` flags are updated, nothing is downloaded twice.
- Options that would be empty are hidden. For example, Text only isn't offered until a transcript or notes exist.

*Reading view.* There's a Listen / Read switch in the player (`/student/Audiolecture/:id`), and the video page has the same switch.
- **Audio lectures.** One block per slide: the slide image (if downloaded), that slide's notes, and the transcript text spoken while it was on screen (from the slide timings).
- **Video lectures.** One block per notes section (time-based parts), with that part's transcript.
- Reaching the last block (`IntersectionObserver`) marks the lecture completed with `via: "text"` (C6).
- Offline search (A3) already works on text-only downloads, because it only needs the transcript.

**Implementation notes (Phase 6)**
- **Measured size.** A 1-hour transcript (9,000 words in 600 segments) is ~73 KB of JSON but **~29 KB gzipped**, as the server sends it. With notes, a 1-hour text-only download is about 30–35 KB. The test used random words, which compress worse than real speech, so real lectures should be smaller. The menu estimates text at 4 bytes per word, plus 1 KB for the transcript and 3 KB for notes.
- **Sizes in lecture lists.** Student lecture lists now include `audioBytes`, `slideBytes`, `originalSize` (audio) and `compressedSize` (video). The transcript status includes `words`. New uploads store `slideBytes`. For older lectures, run `npm run backfill:slide-bytes` in `backend/`, which reads sizes with HEAD requests; until then the menu estimates 60 KB per slide.
- **Online first.** A copy saved without media is used only while offline. Online, the player streams the full lecture, so a text-only download never stops a student from listening.
- **Partial downloads.** IndexedDB records gain `parts: { media, slides }`; records saved before Phase 6 count as full. Upgrading downloads only the missing parts and keeps the transcript, notes and progress. Audio-lecture records now also store each slide's `slideNumber`. Older downloads lacked it, so notes per slide didn't show offline; the player now falls back to the slide's position.
- **Reading completion.** Reaching the end of the reading view counts only after the view has been open for 15 s, so opening a short lecture doesn't complete it by accident.
- **Text only for videos.** Videos have one block per notes section, or per 2 minutes of transcript when there are no notes.
- **Bundle size.** The new JavaScript is ~4.3 KB gzipped.
- **Verified end-to-end in Chrome (24/24 checks)**, with the phone reporting a 2G connection:
  - the menu showed sizes and preselected Text only;
  - the download fetched no audio or images;
  - offline, the lecture opened in the reading view, and reading to the end completed it;
  - the completion synced when the connection came back;
  - "Add audio" downloaded only the audio and slides;
  - "Listen from here" opened the audio at that slide.

**Acceptance criteria**
- A text-only download of a 1-hour lecture is ≤ 100 KB and opens in airplane mode.
- Upgrading to Full later keeps the progress and notes already stored.

---

### A5 — AI practice quizzes

**Problem.** Students have no way to check whether they understood a lecture, and teachers don't have time to write questions for every lecture.

#### 6.5 Decisions
- **Multiple choice only.** 4 options and 1 correct answer. Easy to generate, easy to check offline, and works on any screen.
- **Practice, not exams.** The answer key is downloaded with the quiz so students get instant feedback offline. Holding answers on the server would mean no feedback until the next sync, which removes most of the learning value. The consequence is that a determined student can read the key in IndexedDB. The server still regrades every attempt from the submitted answers (it never trusts a client score), and insights label scores as practice results.
- **Teacher approval is required.** Drafts are never sent to students (design.md principle 3).
- **Automatic draft.** After notes are generated, the worker drafts a quiz without being asked, so it is ready when the teacher next looks. Worker time costs nothing, and the teacher can delete the draft.

#### Lifecycle

```mermaid
stateDiagram-v2
  [*] --> generating: generate_notes done (or teacher clicks "Make a quiz")
  generating --> draft: generate_quiz done
  generating --> draft: teacher writes questions by hand
  draft --> published: teacher approves (version 1)
  published --> published: teacher edits + re-publishes (version + 1)
  published --> hidden: teacher hides
  hidden --> published: teacher shows again
```

#### Worker job `generate_quiz`

*Inputs* (built by the backend, like the other jobs):
```js
{ title, language, sections: [{ slideNumber, startTime, text /* transcript of this part */, points /* notes */ }] }
```

*Algorithm*
1. Pick sections with **≥ 40 spoken words**. For each, ask the model (Ollama, JSON schema output, as in `generateNotes.js`) for **one** question: `{ question, options[4], answer, explanation }`, written in the lecture's language and using only the given text.
2. **Validate each question.** Rejected questions are retried once, then dropped.
   - exactly 4 options, distinct after trimming and lower-casing; `answer` is 0–3;
   - question ≤ 200 characters, option ≤ 100, explanation ≤ 300;
   - no "all of the above" or "none of the above" (or their Hindi equivalents);
   - **Grounding check:** at least half of the correct option's content words appear in the section text, using the existing `tokenize` from `worker/src/lib/align.js`. This catches answers the model made up.
3. **Shuffle options** with a seeded random order, because small models put the right answer first far too often.
4. Keep up to **10** questions spread evenly across the lecture. Each one keeps its `slideNumber` and `startTime`.

Chaining: `generate_notes` done → enqueue `generate_quiz`, unless a quiz already exists for the lecture. "Make a new draft" replaces the draft (after a confirm dialog) and never touches the published version.

#### Data model

```js
// quizzes — one per lecture
{
  lectureType, lectureId, courseId,
  status: "generating" | "draft" | "published" | "hidden",
  draft: [Question],                 // what the teacher edits
  published: { version, questions: [Question], publishedAt } | null,
  model, editedByTeacher: Boolean, updatedAt
}
Question = { id /* short stable id */, text, options: [String × 4], answer: 0-3,
             explanation, slideNumber, startTime, source: "ai" | "teacher" }

// quiz_versions — immutable copy of every published version (grading old attempts)
{ quizId, version, questions: [Question], publishedAt }   // unique { quizId, version }

// quiz_attempts
{ attemptId /* client UUID, unique */, userId, quizId, courseId, lectureType, lectureId,
  version, answers: [Number | null], correct: [Boolean], score, total,
  first: Boolean, startedAt, finishedAt, receivedAt }
// indexes: unique { attemptId }; { quizId, userId }; { courseId }
```

Grading uses the `quiz_versions` snapshot for the attempt's `version`, so editing a quiz never changes old scores. `first` marks each student's first attempt per quiz; insights use it because it is the most honest signal.

#### API

| Method & path | Auth | Purpose |
|---|---|---|
| `GET /api/lectures/:type/:id/quiz?v=<version>` | course member | Published quiz, with an immutable cache header when versioned. `404` if there's none or it's hidden. |
| `GET /api/lectures/:type/:id/quiz/draft` | owning teacher | Draft + published + status |
| `PUT /api/lectures/:type/:id/quiz/draft` | owning teacher | Save edited questions (validated as in the worker, minus the grounding check) |
| `POST /api/lectures/:type/:id/quiz/publish` | owning teacher | Draft → new published version + snapshot |
| `POST /api/lectures/:type/:id/quiz/visibility` | owning teacher | Hide or show |
| `POST /api/lectures/:type/:id/quiz/generate` | owning teacher | Queue a new AI draft |
| `POST /api/students/sync` → `attempts` | student | `[{ attemptId, lectureType, lectureId, version, answers, startedAt, finishedAt }]` → receipts `[{ attemptId, status: "saved" \| "duplicate" \| "rejected", score, total }]` |

Lecture list responses gain `quiz: { status, version, questions }`, which lets the UI show "Practice quiz (8)" and download it with the lecture.

#### Teacher UI
- On the dashboard (`LectureAiStatus`), a quiz badge: *Drafting…*, **Quiz ready to review**, *Published (v2)*, or *Hidden*, plus a push notification when a draft is ready.
- **Quiz editor** (`/teacher/lectures/:type/:id/quiz`): one card per question with editable text, options and explanation, a radio button for the right answer, a "Play this part" link, and delete. "Add question" lets the teacher write their own. **Publish** is disabled while any question fails validation.

#### Student UI
- A "Practice quiz" button below the lecture (and in the offline copy). Questions come one at a time.
- After each answer, instant feedback: right or wrong, the explanation, and **"Listen to this part"** (seeks the player to `startTime`, or jumps to the slide's text block in text-only mode).
- At the end, a score plus the list of missed questions, each linking back to its part of the lecture.
- Retakes are allowed. The student sees their best score; insights use the first attempt.
- Attempts go into the `outbox` store and are sent by the next sync.

**Implementation notes (Phase 7)**
- **The model names the right answer separately.** The worker asks for `{ question, correct, wrong: [3], explanation }` instead of 4 options plus an index. Small models often get the index wrong; with the right answer named, the worker builds the 4 options itself and shuffles them (seeded by lecture and section).
- **Sections.** The backend builds the job's sections from the notes' sections (which carry the key points), else the slides, else the whole lecture. Parts over 600 words are cut into ~400-word chunks, so long videos still get questions from all through the lecture. The worker tries up to 12 sections with ≥ 40 words, keeps up to 10 questions spread evenly, and retries a rejected question once with the reasons in the prompt. Answers that can't be parsed are dropped. Ollama errors fail the job so it is retried.
- **No usable questions** (a very short lecture, or every answer rejected): the backend fails the job with "No usable questions could be made from this lecture", which the teacher sees in the editor. It is not retried.
- **Status.** The stored status is `draft | published | hidden`. "Drafting…" comes from the `generate_quiz` job, like the transcript and notes statuses, so a published quiz can be shown as published while a new draft is being made. `draftChanged` tells the editor and dashboard when the draft differs from the published version.
- **Automatic drafts never overwrite.** The job queued after notes skips saving if the lecture already has a draft. "Make a new AI draft" sends `params.replace` and replaces the draft only. Notes made again don't queue another draft once a quiz exists. The teacher's "Retry" queues a quiz draft when the transcript and notes exist but there's no quiz.
- **Saving needs valid questions.** Save and Publish are both refused (400, with the failing questions and their error codes) while a question breaks a rule; the editor shows the same checks as you type. A question keeps `source: "ai"` after the teacher edits it; new ones are `"teacher"`. At most 20 questions.
- **Attempts.** Rejected (and removed from the outbox): wrong shape, a lecture the student can't access, a version that doesn't exist, the wrong number of answers, or someone else's attempt id. `first` is recomputed after every insert (earliest `finishedAt`), so attempts arriving out of order still mark the right one. A finish time in the future is clamped to the server's time. Deleting a student deletes their attempts.
- **Offline.** The quiz is saved with any download (full, slides or text) and also whenever the quiz page is opened online. The quiz page loads the current version unversioned, so a new version is never hidden behind a cached old one. Best score = the better of the server's best, the saved copy and attempts still in the outbox. "Listen to this part" opens the lecture at `?t=`; a text-only copy opens in the reading view, scrolled to that part.
- **Single-lecture responses** (`GET /api/lectures/audio/:id`, `/video/:id`) also include `quiz` for students, so the player can show the button.
- **Bundle size.** The quiz page and editor load on demand (~2.7 KB gzipped each; precached by the service worker, so they open offline). The main bundle grew ~5.7 KB gzipped, mostly the new English and Hindi text.
- **Sizes.** An attempt upload is ~200 bytes. A question is ~400 bytes of JSON, so a 10-question quiz is ~4 KB before gzip, well under the 8 KB budget. The download menu adds 400 bytes per question to the text size.
- **Verified end-to-end in Chrome (28/28 checks)**, with the real worker job and a stand-in model:
  - finishing notes queued the draft; a made-up answer was caught by the grounding check and retried;
  - students got nothing until the teacher published; an empty option blocked publishing;
  - the student downloaded the lecture as text only and took the quiz in airplane mode, with feedback and a list of missed questions;
  - back online, the attempt synced and left the outbox; sent twice more with a forged score, it was stored once with the server's score;
  - hiding the quiz removed it for students.
- **Not measured yet:** question quality with a real Ollama model on the benchmark lectures (the ≥ 70% kept target), especially in Hindi.

**Acceptance criteria**
- A quiz is never returned to a student before the teacher publishes it.
- A quiz downloaded with a lecture can be taken in airplane mode, with feedback.
- An attempt sent twice is stored once. A forged score is ignored, because the server regrades.
- Editing a published quiz doesn't change existing attempts' scores.
- Benchmark target: on the 5 benchmark lectures, the teacher keeps ≥ 70% of AI questions with no or small edits (recorded in `docs/benchmarks.md`).

---

### A8 — Teacher insights

**Problem.** Teachers can't see who is falling behind, which lectures lose students, or which ideas students get wrong.

**Design.** A new page per course, `/teacher/courses/:courseId/insights`, opened from the teacher dashboard. It has three sections:

1. **Course overview.** Number of students (students in the course's department), published lectures, and average completion. For each lecture: % of students who started, % who completed, number of quiz takers, and average first-attempt score.
2. **Lecture detail** (tap a lecture):
   - **Where students stop.** For each 10-second bucket, the share of students who heard it, drawn as a simple SVG line with slide markers ("most students stop around slide 7"). It is computed by adding up the `heard` bitmaps, downsampled to ≤ 120 points.
   - **Hardest questions.** % correct per question on first attempts, plus the most-chosen wrong option. Teachers can then fix the question or re-explain the topic.
3. **Students.** One row per student: lectures completed, last active, average first-attempt score. Sortable. A **"Needs attention"** filter shows students who have completed < 50% of lectures published more than 7 days ago, or whose average score is < 50%.

**Computation**
- No AI and no new background jobs: MongoDB aggregations run when the page is requested. A department is typically ≤ 200 students, so a course with 30 lectures has ≤ 6,000 progress documents.
- Results are cached in memory for 5 minutes per course. The backend runs as a single instance on Render.
- Bitmaps are summed in Node, since they are small.

**API**

| Method & path | Auth |
|---|---|
| `GET /api/teacher/courses/:courseId/insights` | owning teacher (admins of the college later) |
| `GET /api/teacher/lectures/:type/:id/insights` | owning teacher |

Both responses are ≤ 30 KB, gzipped by the existing `compression` middleware.

**Privacy**
- Teachers see named progress only for students in their own course's department.
- Students see only their own data.
- Deleting a user deletes their `lecture_progress` and `quiz_attempts`.

**Implementation notes (Phase 8)**
- **Opening it.** On the teacher dashboard, each course name links to its insights.
- **Who counts.** Students currently in the course's department; data of students who left the department is ignored. Only published lectures count (not those waiting for slide-timing review).
- **Course numbers.** "Started" = some of the lecture heard (or completed); percentages are of all students. "Average completion" = completed (student, lecture) pairs ÷ students × lectures. "Last active" = the latest of the resume-position time and any quiz attempt (retakes too).
- **Needs attention** shows the reason: *Falling behind* (completed under half of the lectures published more than 7 days ago; publish time is the upload time) and/or *Low quiz scores* (average first-attempt score under 50%). Students with no lectures due and no attempts are never flagged.
- **Where students stop.** Shares are of the students who *started* the lecture, so the line shows drop-off, not who never opened it (that's the "Started" column). The page names the first point where fewer than half are still listening and the slide on screen then. The chart is plain SVG: a 2px indigo line (checked against the white background for colour-blind safety and contrast), dashed slide markers, a hover/arrow-key crosshair with the value, and a "Show as a table" view.
- **Hardest questions** use each student's first try at the *current* version, because earlier versions had other questions; the page says which version and how many students. The course table's "Avg. first score" uses true first attempts at the quiz.
- **Cache.** 5 minutes per course and per lecture, in memory, keyed by course or lecture (only the owning teacher can read them).
- **Sizes.** Measured in the end-to-end test: 589 B (course) and 867 B (lecture) gzipped for one student; a 200-student course is ~25 KB raw before gzip. The page loads on demand (~4.7 KB gzipped); the main bundle grew ~2.7 KB (mostly English and Hindi text).
- **Verified end-to-end in Chrome (14/14 checks):** a student listened to the first ~22 s of a lecture and took its quiz in airplane mode; back online, one sync later the teacher's page showed 100% started, "stopped by slide 2", both questions at 0% right with the most chosen wrong answer, and the student flagged for low scores. A student gets 403.
- **Not done:** admins of the college can't open insights yet ("later" in the API table).

**Acceptance criteria**
- A teacher sees a student's offline listening within one sync of the student coming online, at most 5 minutes later because of the cache.
- A teacher can't open insights for a course they don't teach (`403`).
- The page loads in ≤ 30 KB.

---

## 7. API changes (summary)

| Method & path | Auth | Feature |
|---|---|---|
| `GET /api/lectures`, `GET /api/lectures/audio` | — (removed) | S1 |
| `GET /api/lectures/audio/:id`, transcript, notes | course member (was: anyone or any login) | S1 |
| Student lecture lists | course member; responses gain `progress` and `quiz` | S1, C6, A5 |
| `POST /api/students/sync` | Student | C6, A5 |
| `GET /api/lectures/:type/:id/quiz` | course member | A5 |
| `GET`/`PUT .../quiz/draft`, `POST .../quiz/publish`, `.../quiz/visibility`, `.../quiz/generate` | owning Teacher | A5 |
| `GET /api/teacher/courses/:courseId/insights`, `GET /api/teacher/lectures/:type/:id/insights` | owning Teacher | A8 |
| `POST /api/worker/jobs/...` | worker token; new job type `generate_quiz` | A5 |

---

## 8. Rollout plan

Each phase ships on its own branch and is usable on its own. Numbering continues from design.md.

| Phase | Branch | Contents | Exit criteria |
|---|---|---|---|
| **5. Progress** | `feature/progress-tracking` | S1 access checks, C6 (sync endpoint, IndexedDB v5, progress bars, resume, "Continue" card), V1 video page | S1 and C6 acceptance criteria; offline listening appears on the server after reconnecting |
| **6. Text-only mode** | `feature/text-only-mode` | L2 download menu with sizes, reading view, upgrade to full, `slideBytes` + backfill script | A text-only lecture is ≤ 100 KB and works in airplane mode |
| **7. Practice quizzes** | `feature/ai-practice-quizzes` | `generate_quiz` worker job, quiz editor, student quiz with offline attempts | A5 acceptance criteria; quiz quality measured on the benchmark set |
| **8. Teacher insights** | `feature/teacher-insights` | A8 course and lecture insights | A8 acceptance criteria |

L2 comes before quizzes because it is small, helps the students with the worst connections straight away, and doesn't depend on the worker.

### Testing strategy
- **Backend** (`node:test` + in-memory MongoDB, as in Phases 1–4):
  - access checks for every endpoint, across two departments;
  - merge rules (OR, last-writer-wins and completion, applied twice and in both orders);
  - attempt idempotency and regrading;
  - quiz versioning;
  - insights numbers on a small fixed dataset.
- **Worker:** quiz validation and grounding check unit-tested with good and bad model outputs; the job tested against the fake Ollama used in Phase 4.
- **Frontend:** unit tests for `lib/progress.js` (bucket counting, seek detection, encode/decode, merge).
- **End-to-end** (puppeteer, as in Phases 3–4):
  1. Listen offline, go online, and check that the teacher's insights show it.
  2. Download text-only in airplane mode.
  3. Take a quiz offline, send the attempt twice, and check that it is stored once.
- **Manual:** Chrome DevTools "Slow 3G" and "Offline" on a low-end Android phone before each phase ships.

---

## 9. Risks and open questions

### Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Small models write weak or wrong questions, especially in Hindi | Bad practice questions | Teacher approval required; validation + grounding check; benchmark target (≥ 70% kept); teacher can write their own |
| Students read the answer key from IndexedDB | Inflated practice scores | Positioned as practice; server regrades; first-attempt scores only; real exams are out of scope |
| Browser evicts IndexedDB before a sync | Lost progress | `navigator.storage.persist()`; sync on every reconnect; nothing deleted before the server acknowledges it |
| Wrong phone clock | Wrong "resume" position | Only `lastPosition` uses client time, and future times are clamped; heard data and attempts don't depend on clocks |
| Render instance asleep when a sync arrives | Slow first sync (~30–50 s) | Sync runs in the background with a long timeout and backoff; the UI never waits for it |
| More worker time per lecture | Notes and quizzes arrive later | Quiz drafts run last in the chain and are small (≤ 10 model calls); teacher can still write a quiz by hand |
| Department ≠ class (e.g. electives shared across departments) | Wrong student list in insights | Accepted for now; a later batch can add explicit enrolment without changing the progress data |

### Decisions (2026-12-12)
The proposals were accepted:
1. **Named progress for teachers:** yes. Teachers see each student's progress by name, for their own courses only.
2. **Completion threshold:** 90% heard.
3. **Which score counts:** the first attempt in insights; students see their best.
4. **Automatic quiz drafts:** yes, after notes are generated.
5. **Electives:** department = class list for now. Explicit enrolment moves up if students take courses outside their department.
