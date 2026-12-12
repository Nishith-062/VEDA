// C6 — lecture progress on the device (docs/design-learning-loop.md §C6).
// Pure functions only, so they can be unit-tested in Node.
//
// A lecture's timeline is cut into 10-second buckets. A bucket counts as heard once at
// least 5 seconds of it were played normally (seeking past it doesn't count).
// `heard` is a base64 bitmap: bucket i is bit (i % 8) of byte floor(i / 8), least
// significant bit first — the same layout as the backend (services/progress.service.js).

export const BUCKET_SECONDS = 10;
export const HEARD_AFTER = 5;
export const COMPLETE_SHARE = 0.9;
export const RESUME_AFTER = 30; // offer "continue from…" only past this point
const MAX_STEP = 2; // a forward jump bigger than this between time updates is a seek

/* ---------- bitmap ---------- */

export const base64ToBytes = (text) => {
  if (!text) return new Uint8Array(0);
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
};

export const bytesToBase64 = (bytes) => {
  let raw = "";
  for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw);
};

export const orHeard = (a, b) => {
  const x = base64ToBytes(a);
  const y = base64ToBytes(b);
  const out = new Uint8Array(Math.max(x.length, y.length));
  for (let i = 0; i < out.length; i++) out[i] = (x[i] || 0) | (y[i] || 0);
  return bytesToBase64(out);
};

export const addBuckets = (heard, buckets) => {
  if (!buckets.length) return heard;
  const old = base64ToBytes(heard);
  const out = new Uint8Array(Math.max(old.length, (Math.max(...buckets) >> 3) + 1));
  out.set(old);
  for (const b of buckets) out[b >> 3] |= 1 << (b & 7);
  return bytesToBase64(out);
};

export const heardSeconds = (heard, duration) => {
  const bytes = base64ToBytes(heard);
  const limit = duration > 0 ? Math.ceil(duration / BUCKET_SECONDS) : bytes.length * 8;
  let buckets = 0;
  for (let i = 0; i < limit && i >> 3 < bytes.length; i++) if (bytes[i >> 3] & (1 << (i & 7))) buckets++;
  const seconds = buckets * BUCKET_SECONDS;
  return duration > 0 ? Math.min(seconds, duration) : seconds;
};

export const heardPercent = (heard, duration) =>
  duration > 0 ? Math.min(100, Math.round((heardSeconds(heard, duration) / duration) * 100)) : 0;

/* ---------- playback tracking ---------- */

export const createTracker = () => ({ last: null, partial: new Map() });

// Call after a seek or pause, so the jump isn't counted as listening.
export const resetTracker = (tracker) => {
  tracker.last = null;
};

// Feed the player's current time (from "timeupdate"). Returns the buckets that have just
// become heard. Steps backwards or larger than MAX_STEP seconds are treated as seeks.
export const trackTime = (tracker, time, duration = 0) => {
  const last = tracker.last;
  tracker.last = time;
  if (last == null || !(time > last) || time - last > MAX_STEP) return [];

  const newly = [];
  for (let from = last; from < time; ) {
    const bucket = Math.floor(from / BUCKET_SECONDS);
    const end = Math.min(time, (bucket + 1) * BUCKET_SECONDS);
    // The last bucket of a lecture can be shorter than 10 s
    const bucketLength = duration > 0 ? Math.min(BUCKET_SECONDS, duration - bucket * BUCKET_SECONDS) : BUCKET_SECONDS;
    const needed = Math.max(0.5, Math.min(HEARD_AFTER, bucketLength / 2));
    const before = tracker.partial.get(bucket) || 0;
    const after = before + (end - from);
    tracker.partial.set(bucket, after);
    if (before < needed && after >= needed) newly.push(bucket);
    from = end;
  }
  return newly;
};

/* ---------- records (IndexedDB "progress" store) ---------- */

export const progressKey = (lectureType, lectureId) => `${lectureType}:${lectureId}`;

export const newRecord = ({ userId, lectureType, lectureId, courseId = null, title = "" }) => ({
  id: progressKey(lectureType, lectureId),
  userId,
  lectureType,
  lectureId: String(lectureId),
  courseId,
  title,
  duration: 0,
  heard: "",
  lastPosition: 0,
  positionAt: 0, // ms, device clock
  completedAt: null, // ms
  completedVia: null, // "listen" | "text"
  dirty: false, // not yet sent to the server
  updatedAt: 0,
});

// Server sync item → record fields (dates become ms).
export const fromServer = (p) => ({
  id: progressKey(p.lectureType, p.lectureId),
  lectureType: p.lectureType,
  lectureId: String(p.lectureId),
  duration: p.duration || 0,
  heard: p.heard || "",
  lastPosition: p.lastPosition || 0,
  positionAt: p.positionAt ? new Date(p.positionAt).getTime() : 0,
  completedAt: p.completedAt ? new Date(p.completedAt).getTime() : null,
  completedVia: p.completedVia || null,
  dirty: false,
  updatedAt: 0,
});

// Same rules as the server: OR the bitmaps, latest position wins, completion sticks.
export const mergeRecords = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  const later = (b.positionAt || 0) > (a.positionAt || 0) ? b : a;
  const firstDone = [a, b].filter((r) => r.completedAt).sort((x, y) => x.completedAt - y.completedAt)[0];
  return {
    ...a,
    userId: b.userId || a.userId,
    courseId: b.courseId || a.courseId,
    title: b.title || a.title,
    duration: Math.max(a.duration || 0, b.duration || 0),
    heard: orHeard(a.heard, b.heard),
    lastPosition: later.lastPosition,
    positionAt: later.positionAt,
    completedAt: firstDone?.completedAt ?? null,
    completedVia: firstDone?.completedVia ?? null,
    dirty: !!(a.dirty || b.dirty),
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0),
  };
};

export const isHeardComplete = (record) =>
  record.duration > 0 && heardSeconds(record.heard, record.duration) >= COMPLETE_SHARE * record.duration;

export const toSyncItem = (record) => ({
  lectureType: record.lectureType,
  lectureId: record.lectureId,
  duration: Math.round(record.duration || 0),
  heard: record.heard || "",
  lastPosition: Math.round(record.lastPosition || 0),
  positionAt: record.positionAt ? new Date(record.positionAt).toISOString() : null,
  ...(record.completedVia === "text" ? { completed: "text" } : {}),
});

// What to show on a lecture card: the server's summary ({ p, pos, done }) or this device's
// record, whichever is further along (the device may not have synced yet).
export const displayProgress = (summary, record) => ({
  percent: Math.max(summary?.p || 0, record ? heardPercent(record.heard, record.duration) : 0),
  done: !!(summary?.done || record?.completedAt),
});

// Where "continue from…" should start: this device's position if it has one, else the server's.
export const resumePosition = (summary, record) => {
  const done = summary?.done || record?.completedAt;
  const pos = record?.positionAt ? record.lastPosition : summary?.pos || 0;
  return !done && pos > RESUME_AFTER ? pos : null;
};

export const lecturePath = (lectureType, lectureId) =>
  lectureType === "audio" ? `/student/Audiolecture/${lectureId}` : `/student/video/${lectureId}`;

// The most recently played lecture that isn't finished, for the dashboard.
export const pickContinue = (records, userId) =>
  records
    .filter((r) => r.userId === userId && !r.completedAt && r.lastPosition > RESUME_AFTER && r.title)
    .sort((a, b) => (b.positionAt || 0) - (a.positionAt || 0))[0] || null;
