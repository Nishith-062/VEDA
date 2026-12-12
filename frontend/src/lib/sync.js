import api from "../api/client";
import { BACKEND_URL } from "../config";
import { useAuthStore } from "../store/useAuthStore";
import { getAllProgress, updateProgress, getOutbox, removeFromOutbox } from "./videoDB";
import { fromServer, mergeRecords, toSyncItem } from "./progress";
import { toAttemptItem } from "./quiz";

// Offline-first sync (docs/design-learning-loop.md §5.1).
// Progress and finished quiz attempts are written to IndexedDB first; this sends unsent
// ("dirty") progress records and the attempt outbox in batches.
// Every merge on the server is idempotent, so sending something twice is harmless and a
// record is only marked clean once the server has answered for it.
//
// Triggers: app start / login, the "online" event, every 2 minutes (only sends if something
// changed — i.e. while a lecture is playing), pause/end of playback, and a last keepalive
// request when the page is hidden.

const BATCH = 50;
const INTERVAL = 2 * 60 * 1000;
const BACKOFF = [30 * 1000, 2 * 60 * 1000, 10 * 60 * 1000];

let inFlight = null;
let failures = 0;
let nextAllowed = 0;
let started = false;
// Latest unsent record per lecture, kept in memory so the page-hide flush needs no async read
const pending = new Map();

const student = () => {
  const user = useAuthStore.getState().authUser;
  return user?.role === "Student" ? user : null;
};

// The player calls this after saving a record locally.
export const noteDirty = (record) => {
  if (record?.dirty) pending.set(record.id, record);
};

export const ATTEMPTS_SYNCED = "veda:attempts-synced";

const sendBatch = async (batch, attempts = []) => {
  const { data } = await api.post(
    "/students/sync",
    { progress: batch.map(toSyncItem), attempts: attempts.map(toAttemptItem) },
    { timeout: 60000 }
  );

  // Every answered attempt leaves the outbox: saved, already there, or refused for good
  const receipts = data.attempts || [];
  if (receipts.length) {
    await removeFromOutbox(receipts.map((r) => r.attemptId).filter(Boolean));
    window.dispatchEvent(new CustomEvent(ATTEMPTS_SYNCED, { detail: receipts }));
  }

  const answered = new Map((data.progress || []).map((p) => [`${p.lectureType}:${p.lectureId}`, p]));

  for (const sent of batch) {
    const server = answered.get(sent.id);
    await updateProgress(sent.id, (current) => {
      const base = current || sent;
      // Not answered = refused (e.g. no longer in the student's courses): stop resending it
      const merged = server ? mergeRecords(base, fromServer(server)) : base;
      // Still dirty if the player changed it while the request was in flight
      return { ...merged, dirty: !!server && base.updatedAt !== sent.updatedAt };
    });
    if (pending.get(sent.id)?.updatedAt === sent.updatedAt) pending.delete(sent.id);
  }
};

// Sends everything unsent. Resolves true when there was nothing to send or it all went through.
export function syncNow({ force = false } = {}) {
  if (inFlight) return inFlight;
  const user = student();
  if (!user || !navigator.onLine) return Promise.resolve(false);
  if (!force && Date.now() < nextAllowed) return Promise.resolve(false);

  inFlight = (async () => {
    try {
      const dirty = (await getAllProgress()).filter((r) => r.dirty && r.userId === user._id);
      const outbox = (await getOutbox()).filter((a) => a.userId === user._id);
      for (let i = 0; i < Math.max(dirty.length, outbox.length); i += BATCH) {
        await sendBatch(dirty.slice(i, i + BATCH), outbox.slice(i, i + BATCH));
      }
      failures = 0;
      nextAllowed = 0;
      return true;
    } catch (err) {
      // Offline, timeout, or the free server waking up: keep the data and try again later
      nextAllowed = Date.now() + BACKOFF[Math.min(failures, BACKOFF.length - 1)];
      failures += 1;
      console.warn("Sync failed; will retry:", err?.message);
      return false;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

// Page is being hidden (tab switch, app closed): one fire-and-forget request that survives
// the page going away. Records stay dirty, so the next normal sync confirms them.
const flushOnHide = () => {
  if (document.visibilityState !== "hidden" || !navigator.onLine) return;
  const user = student();
  const items = [...pending.values()].filter((r) => r.userId === user?._id).slice(0, BATCH);
  if (!user || !items.length) return;

  const { token } = useAuthStore.getState();
  fetch(`${BACKEND_URL}/api/students/sync`, {
    method: "POST",
    keepalive: true,
    credentials: "include",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ progress: items.map(toSyncItem) }),
  }).catch(() => {});
};

// Call when a student is logged in. Safe to call repeatedly.
export function startSync() {
  if (!started) {
    started = true;
    navigator.storage?.persist?.().catch(() => {}); // ask the browser not to evict unsynced data
    window.addEventListener("online", () => syncNow({ force: true }));
    document.addEventListener("visibilitychange", flushOnHide);
    setInterval(() => syncNow(), INTERVAL);
  }
  syncNow({ force: true });
}
