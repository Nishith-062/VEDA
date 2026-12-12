import toast from "react-hot-toast";
import { mergeRecords } from "./progress.js";

// lib/videoDB.js
const DB_NAME = "VideoDB";
const STORE_NAME = "videos";
const AudioLectureStore = "audiolecture";
const TranscriptStore = "transcripts"; // id: "<audio|video>:<lectureId>"
const NotesStore = "notes"; // id: "<audio|video>:<lectureId>"
const ProgressStore = "progress"; // id: "<audio|video>:<lectureId>" (C6)
const OutboxStore = "outbox"; // quiz attempts waiting to sync (A5)
const QuizStore = "quizzes"; // id: "<audio|video>:<lectureId>" (A5)
const DB_VERSION = 5;

/* ---------- Open DB with Auto-Recovery ---------- */
export async function openDB() {
  return new Promise((resolve, reject) => {
    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      console.error("❌ IndexedDB open() threw an exception:", err);
      indexedDB.deleteDatabase(DB_NAME);
      return reject(err);
    }

    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      console.log("🔧 Upgrading/Initializing IndexedDB schema...");

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains(AudioLectureStore)) {
        db.createObjectStore(AudioLectureStore, { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains(TranscriptStore)) {
        db.createObjectStore(TranscriptStore, { keyPath: "id" });
      }

      for (const name of [NotesStore, ProgressStore, OutboxStore, QuizStore]) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
      }
    };

    request.onsuccess = (e) => {
      console.log("✅ IndexedDB opened successfully");
      resolve(e.target.result);
    };

    request.onerror = async (e) => {
      console.error("⚠️ IndexedDB open failed:", e.target.error);

      // Attempt to delete corrupted DB and retry once
      try {
        console.warn("🧹 Attempting recovery: deleting corrupted database...");
        await new Promise((res) => {
          const del = indexedDB.deleteDatabase(DB_NAME);
          del.onsuccess = del.onerror = del.onblocked = res;
        });

        console.info("♻️ Retrying to open new clean database...");
        const retryReq = indexedDB.open(DB_NAME, DB_VERSION);
        retryReq.onupgradeneeded = request.onupgradeneeded;
        retryReq.onsuccess = (ev) => resolve(ev.target.result);
        retryReq.onerror = (ev) => reject(ev.target.error);
      } catch (err) {
        reject(err);
      }
    };
  });
}

/* ---------- Helper: Generic Transaction Runner ---------- */
async function runTransaction(storeName, mode, operation) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);

    const request = operation(store);

    tx.oncomplete = () => resolve(true);
    tx.onerror = (e) => {
      console.error(`❌ Transaction failed for ${storeName}:`, e.target.error);
      reject(e.target.error);
    };
  });
}

/* ---------- Optional: Check storage usage before large saves ---------- */
export async function checkStorageQuota() {
  if (navigator.storage && navigator.storage.estimate) {
    try {
      const { quota, usage } = await navigator.storage.estimate();
      const percent = ((usage / quota) * 100).toFixed(2);
      console.log(`💾 Storage usage: ${percent}% (${usage} / ${quota} bytes)`);

      if (percent > 90) {
        toast.error("⚠️ Storage almost full — please delete some downloads to continue.");
        return false;
      }
    } catch (err) {
      console.warn("Unable to check storage quota:", err);
    }
  }
  return true;
}

/* ---------- Video Functions ---------- */
export async function addVideo(video) {
  if (!(await checkStorageQuota())) return false;
  return runTransaction(STORE_NAME, "readwrite", (store) => store.put(video));
}

export async function getAllVideos() {
  return new Promise(async (resolve, reject) => {
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();
      request.onsuccess = (e) => resolve(e.target.result);
      request.onerror = (e) => reject(e.target.error);
    } catch (err) {
      reject(err);
    }
  });
}

/* ---------- Audio Lecture Functions ---------- */
export async function addLecture(lecture) {
  if (!(await checkStorageQuota())) return false;
  return runTransaction(AudioLectureStore, "readwrite", (store) => store.put(lecture));
}

export async function getLectureById(id) {
  return new Promise(async (resolve, reject) => {
    try {
      const db = await openDB();
      const tx = db.transaction(AudioLectureStore, "readonly");
      const store = tx.objectStore(AudioLectureStore);
      const request = store.get(id);
      request.onsuccess = (e) => resolve(e.target.result);
      request.onerror = (e) => reject(e.target.error);
    } catch (err) {
      reject(err);
    }
  });
}

export async function getAllLectures() {
  return new Promise(async (resolve, reject) => {
    try {
      const db = await openDB();
      const tx = db.transaction(AudioLectureStore, "readonly");
      const store = tx.objectStore(AudioLectureStore);
      const request = store.getAll();
      request.onsuccess = (e) => resolve(e.target.result);
      request.onerror = (e) => reject(e.target.error);
    } catch (err) {
      reject(err);
    }
  });
}

/* ---------- Transcripts (searchable offline) ---------- */
export const transcriptKey = (lectureType, lectureId) => `${lectureType}:${lectureId}`;

// transcript: { lectureType, lectureId, title, version, language, segments }
export async function saveTranscript(transcript) {
  return runTransaction(TranscriptStore, "readwrite", (store) =>
    store.put({ ...transcript, id: transcriptKey(transcript.lectureType, transcript.lectureId) })
  );
}

const readStore = async (storeName, read) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const request = read(db.transaction(storeName, "readonly").objectStore(storeName));
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror = (e) => reject(e.target.error);
  });
};

export const getStoredTranscript = (lectureType, lectureId) =>
  readStore(TranscriptStore, (store) => store.get(transcriptKey(lectureType, lectureId)));

export const getAllStoredTranscripts = () => readStore(TranscriptStore, (store) => store.getAll());

/* ---------- AI notes (readable offline) ---------- */
export async function saveNotesOffline(notes) {
  return runTransaction(NotesStore, "readwrite", (store) =>
    store.put({ ...notes, id: transcriptKey(notes.lectureType, notes.lectureId) })
  );
}

export const getStoredNotes = (lectureType, lectureId) =>
  readStore(NotesStore, (store) => store.get(transcriptKey(lectureType, lectureId)));

export const getVideoById = (id) => readStore(STORE_NAME, (store) => store.get(id));

// Downloads saved by older versions may hold the media as a data: URL or raw bytes.
export function toBlob(stored, type = "video/mp4") {
  if (!stored) return null;
  if (stored instanceof Blob) return stored;
  if (typeof stored === "string" && stored.startsWith("data:")) {
    const [header, body] = stored.split(",");
    const mime = header.match(/:(.*?);/)?.[1];
    const raw = atob(body);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Blob([bytes], { type: mime || type });
  }
  if (stored instanceof ArrayBuffer) return new Blob([stored], { type });
  if (ArrayBuffer.isView(stored)) return new Blob([stored], { type });
  return null;
}

/* ---------- Lecture progress (C6) ---------- */
export const getProgress = (lectureType, lectureId) =>
  readStore(ProgressStore, (store) => store.get(transcriptKey(lectureType, lectureId)));

export const getAllProgress = () => readStore(ProgressStore, (store) => store.getAll());

// Read-modify-write in one transaction, so the player and the sync never overwrite each other.
// `change(current | undefined)` returns the record to store.
export async function updateProgress(id, change) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ProgressStore, "readwrite");
    const store = tx.objectStore(ProgressStore);
    let result;
    const request = store.get(id);
    request.onsuccess = () => {
      result = change(request.result);
      store.put(result);
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
  });
}

// Merges a record from the player into what is stored (OR heard, latest position).
export const saveProgress = (record) => updateProgress(record.id, (current) => mergeRecords(current, record));

/* ---------- Practice quizzes (A5) ---------- */
// quiz: { lectureType, lectureId, title, version, questions, best? }
export const saveQuizOffline = (quiz) =>
  runTransaction(QuizStore, "readwrite", (store) => store.put({ ...quiz, id: transcriptKey(quiz.lectureType, quiz.lectureId) }));

export const getStoredQuiz = (lectureType, lectureId) =>
  readStore(QuizStore, (store) => store.get(transcriptKey(lectureType, lectureId)));

export const getAllStoredQuizzes = () => readStore(QuizStore, (store) => store.getAll());

// Finished attempts waiting to be sent; id = the attempt's UUID
export const addToOutbox = (attempt) => runTransaction(OutboxStore, "readwrite", (store) => store.put(attempt));
export const getOutbox = () => readStore(OutboxStore, (store) => store.getAll());
export const removeFromOutbox = (ids) =>
  runTransaction(OutboxStore, "readwrite", (store) => ids.forEach((id) => store.delete(id)));
