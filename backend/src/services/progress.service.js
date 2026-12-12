import mongoose from "mongoose";
import LectureProgress from "../models/lectureProgress.model.js";
import Course from "../models/course.model.js";
import AudioLecture from "../models/audioLecture.model.js";
import Lecture from "../models/videoLecture.model.js";
import { lectureModel } from "./aiJobs.service.js";
import { LECTURE_TYPES, PUBLISHED, canViewCourse, isPublished } from "./access.service.js";

// C6 — progress tracking (docs/design-learning-loop.md §C6).
//
// A lecture's timeline is cut into 10-second buckets. `heard` is a bitmap: bucket i is
// bit (i % 8) of byte floor(i / 8), least significant bit first. The frontend
// (src/lib/progress.js) uses the same layout.
//
// Every merge rule is safe to apply twice and in any order, so offline devices can sync
// whenever they like:
//   heard        → bitwise OR
//   duration     → the lecture's own duration when known, else the largest reported
//   lastPosition → the value with the later client timestamp (future times clamped)
//   completedAt  → set once, never cleared

export const BUCKET_SECONDS = 10;
export const MAX_DURATION = 6 * 60 * 60;
export const MAX_HEARD_BYTES = Math.ceil(MAX_DURATION / BUCKET_SECONDS / 8);
export const COMPLETE_SHARE = 0.9;
export const MAX_SYNC_ITEMS = 50;

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

// base64 → Buffer; "" or missing → empty; invalid or too long → null
export const decodeHeard = (value) => {
  if (value == null || value === "") return Buffer.alloc(0);
  if (typeof value !== "string" || value.length > Math.ceil(MAX_HEARD_BYTES / 3) * 4 || !BASE64.test(value)) {
    return null;
  }
  return Buffer.from(value, "base64");
};

export const orHeard = (a, b) => {
  const out = Buffer.alloc(Math.max(a.length, b.length));
  for (let i = 0; i < out.length; i++) out[i] = (a[i] || 0) | (b[i] || 0);
  return out;
};

export const countHeardSeconds = (heard, duration) => {
  const limit = duration > 0 ? Math.ceil(duration / BUCKET_SECONDS) : heard.length * 8;
  let buckets = 0;
  for (let i = 0; i < limit && i >> 3 < heard.length; i++) {
    if (heard[i >> 3] & (1 << (i & 7))) buckets++;
  }
  const seconds = buckets * BUCKET_SECONDS;
  return duration > 0 ? Math.min(seconds, duration) : seconds;
};

const finite = (n) => typeof n === "number" && Number.isFinite(n);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// One item of a sync request → clean values, or null if it's malformed.
export const parseItem = (raw) => {
  if (!raw || typeof raw !== "object") return null;
  const { lectureType, lectureId } = raw;
  if (!LECTURE_TYPES.includes(lectureType) || !mongoose.Types.ObjectId.isValid(lectureId)) return null;
  const heard = decodeHeard(raw.heard);
  if (!heard) return null;

  const positionAt = raw.positionAt == null ? null : new Date(raw.positionAt);
  return {
    lectureType,
    lectureId: String(lectureId),
    heard,
    duration: finite(raw.duration) ? clamp(raw.duration, 0, MAX_DURATION) : 0,
    lastPosition: finite(raw.lastPosition) ? clamp(raw.lastPosition, 0, MAX_DURATION) : 0,
    positionAt: positionAt && !Number.isNaN(positionAt.getTime()) ? positionAt : null,
    completed: raw.completed === "text" ? "text" : null,
  };
};

// Stored bitmaps come back as Buffer (documents) or BSON Binary (lean queries).
export const asBuffer = (heard) => {
  if (!heard) return Buffer.alloc(0);
  if (Buffer.isBuffer(heard)) return heard;
  if (heard._bsontype === "Binary") return Buffer.from(heard.buffer.subarray(0, heard.position));
  if (heard instanceof Uint8Array) return Buffer.from(heard.buffer, heard.byteOffset, heard.byteLength);
  return Buffer.alloc(0);
};

const EMPTY = { heard: Buffer.alloc(0), duration: 0, lastPosition: 0, positionAt: null, completedAt: null, completedVia: null };

// Pure merge of stored progress with one incoming item. Returns the fields to store.
export const mergeProgress = (stored, incoming, { lectureDuration = 0, now = new Date() } = {}) => {
  const current = { ...EMPTY, ...(stored || {}) };
  const storedHeard = asBuffer(current.heard);

  const duration =
    lectureDuration > 0 ? lectureDuration : Math.max(current.duration || 0, incoming.duration || 0);
  const heard = orHeard(storedHeard, incoming.heard);
  const heardSeconds = countHeardSeconds(heard, duration);

  let { lastPosition, positionAt } = current;
  const incomingAt = incoming.positionAt && new Date(Math.min(incoming.positionAt.getTime(), now.getTime()));
  if (incomingAt && (!positionAt || incomingAt > new Date(positionAt))) {
    lastPosition = clamp(incoming.lastPosition, 0, duration || MAX_DURATION);
    positionAt = incomingAt;
  }

  let { completedAt, completedVia } = current;
  if (!completedAt) {
    if (duration > 0 && heardSeconds >= COMPLETE_SHARE * duration) {
      completedAt = now;
      completedVia = "listen";
    } else if (incoming.completed === "text") {
      completedAt = now;
      completedVia = "text";
    }
  }

  return { duration, heard, heardSeconds, lastPosition, positionAt, completedAt, completedVia };
};

const heardPercent = (p) => (p.duration > 0 ? Math.min(100, Math.round((p.heardSeconds / p.duration) * 100)) : 0);

// Full progress, as returned by the sync endpoint.
export const toClient = (p) => ({
  lectureType: p.lectureType,
  lectureId: String(p.lectureId),
  duration: p.duration,
  heard: asBuffer(p.heard).toString("base64"),
  heardPercent: heardPercent(p),
  lastPosition: p.lastPosition,
  positionAt: p.positionAt,
  completedAt: p.completedAt,
  completedVia: p.completedVia,
});

// Compact form embedded in lecture lists (≤ 40 bytes per lecture).
export const toSummary = (p) =>
  p ? { p: heardPercent(p), pos: Math.round(p.lastPosition || 0), done: !!p.completedAt } : null;

// Saves one item with optimistic concurrency, so two devices syncing at once can't lose data.
const saveItem = async (userId, lecture, item, now) => {
  const key = { userId, lectureType: item.lectureType, lectureId: lecture._id };
  for (let attempt = 0; attempt < 5; attempt++) {
    const stored = await LectureProgress.findOne(key).lean();
    const merged = mergeProgress(stored, item, { lectureDuration: lecture.duration || 0, now });

    if (!stored) {
      try {
        return (await LectureProgress.create({ ...key, courseId: lecture.course_id, ...merged })).toObject();
      } catch (err) {
        if (err.code === 11000) continue; // another request created it first
        throw err;
      }
    }

    const updated = await LectureProgress.findOneAndUpdate(
      { _id: stored._id, rev: stored.rev },
      { $set: { ...merged, courseId: lecture.course_id }, $inc: { rev: 1 } },
      { new: true }
    ).lean();
    if (updated) return updated;
  }
  throw new Error("Progress changed too often; try again");
};

// POST /api/students/sync → progress part. Items the student can't access are rejected.
export const syncProgress = async (user, rawItems, now = new Date()) => {
  const items = rawItems.map(parseItem);
  const rejected = [];

  const lectures = new Map(); // "<type>:<id>" → lecture
  for (const type of LECTURE_TYPES) {
    const ids = items.filter((i) => i?.lectureType === type).map((i) => i.lectureId);
    if (!ids.length) continue;
    const found = await lectureModel(type)
      .find({ _id: { $in: ids } })
      .select("course_id duration status faculty_id")
      .lean();
    for (const l of found) lectures.set(`${type}:${l._id}`, l);
  }
  const courseIds = [...new Set([...lectures.values()].map((l) => String(l.course_id)))];
  const courses = new Map(
    (await Course.find({ _id: { $in: courseIds } }).select("faculty_id college_id department_id").lean()).map((c) => [
      String(c._id),
      c,
    ])
  );

  const progress = [];
  for (const [index, item] of items.entries()) {
    const lecture = item && lectures.get(`${item.lectureType}:${item.lectureId}`);
    const allowed =
      lecture && isPublished(lecture) && canViewCourse(user, courses.get(String(lecture.course_id)));
    if (!allowed) {
      rejected.push({ lectureType: rawItems[index]?.lectureType, lectureId: rawItems[index]?.lectureId });
      continue;
    }
    progress.push(toClient(await saveItem(user._id, lecture, item, now)));
  }
  return { progress, rejected };
};

// Adds `progress: { p, pos, done } | null` to each lecture of one type, for one student.
export const withProgress = async (userId, lectureType, lectures) => {
  if (!lectures.length) return lectures;
  const rows = await LectureProgress.find({
    userId,
    lectureType,
    lectureId: { $in: lectures.map((l) => l._id) },
  })
    .select("lectureId duration heardSeconds lastPosition completedAt")
    .lean();
  const byId = new Map(rows.map((r) => [String(r.lectureId), r]));
  return lectures.map((l) => ({ ...l, progress: toSummary(byId.get(String(l._id))) }));
};

// { "<courseId>": { done, total } } — completed vs published lectures, per course.
export const courseProgress = async (userId, courseIds) => {
  const ids = courseIds.map((id) => new mongoose.Types.ObjectId(String(id)));
  const count = (Model, extra = {}) =>
    Model.aggregate([{ $match: { course_id: { $in: ids }, ...extra } }, { $group: { _id: "$course_id", n: { $sum: 1 } } }]);

  const [audio, video, done] = await Promise.all([
    count(AudioLecture, PUBLISHED),
    count(Lecture),
    LectureProgress.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(String(userId)), courseId: { $in: ids }, completedAt: { $ne: null } } },
      { $group: { _id: "$courseId", n: { $sum: 1 } } },
    ]),
  ]);

  const result = Object.fromEntries(ids.map((id) => [String(id), { done: 0, total: 0 }]));
  for (const row of [...audio, ...video]) result[String(row._id)].total += row.n;
  for (const row of done) {
    const entry = result[String(row._id)];
    entry.done = Math.min(entry.total, row.n); // ignore progress of deleted lectures
  }
  return result;
};
