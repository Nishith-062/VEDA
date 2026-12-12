import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addBuckets,
  base64ToBytes,
  createTracker,
  displayProgress,
  fromServer,
  heardPercent,
  heardSeconds,
  isHeardComplete,
  mergeRecords,
  newRecord,
  orHeard,
  pickContinue,
  resetTracker,
  resumePosition,
  toSyncItem,
  trackTime,
} from "../src/lib/progress.js";

// Plays from `from` to `to` with time updates every 0.25 s, like a browser does.
const play = (tracker, from, to, duration) => {
  const buckets = [];
  for (let t = from; t <= to + 1e-9; t += 0.25) buckets.push(...trackTime(tracker, Math.round(t * 100) / 100, duration));
  return buckets;
};

test("bitmap layout matches the backend: bucket i is bit i % 8 of byte i / 8", () => {
  const heard = addBuckets("", [0, 9]);
  assert.deepEqual([...base64ToBytes(heard)], [0b00000001, 0b00000010]);
  assert.equal(heardSeconds(heard, 100), 20);
  assert.equal(orHeard(addBuckets("", [1]), addBuckets("", [2])), addBuckets("", [1, 2]));
});

test("a bucket counts as heard after 5 seconds of normal playback", () => {
  const tracker = createTracker();
  assert.deepEqual(play(tracker, 0, 4.75, 100), []);
  assert.deepEqual(play(tracker, 5, 5, 100), [0]);
  assert.deepEqual(play(tracker, 5.25, 25, 100), [1, 2]);
});

test("seeking forward or backward is not listening", () => {
  const tracker = createTracker();
  play(tracker, 0, 1, 100);
  assert.deepEqual(trackTime(tracker, 60, 100), [], "jump to 60 s");
  assert.deepEqual(trackTime(tracker, 59, 100), [], "backwards");
  resetTracker(tracker);
  assert.deepEqual(trackTime(tracker, 61, 100), []);
});

test("the short last bucket of a lecture can still be heard", () => {
  const tracker = createTracker();
  assert.deepEqual(play(tracker, 90, 92, 92), [9], "2 s bucket needs 1 s");
});

test("listening to 90% completes, skipping to the end does not", () => {
  const record = { ...newRecord({ userId: "u", lectureType: "audio", lectureId: "l" }), duration: 100 };
  const almost = { ...record, heard: addBuckets("", [0, 1, 2, 3, 4, 5, 6, 7]) };
  assert.equal(isHeardComplete(almost), false);
  assert.equal(isHeardComplete({ ...almost, heard: addBuckets(almost.heard, [8]) }), true);
  assert.equal(isHeardComplete({ ...record, heard: addBuckets("", [9]) }), false);
  assert.equal(heardPercent(addBuckets("", [9]), 100), 10);
});

test("records merge like the server: OR, latest position, completion sticks", () => {
  const base = newRecord({ userId: "u", lectureType: "video", lectureId: "v" });
  const a = { ...base, heard: addBuckets("", [0]), lastPosition: 40, positionAt: 2000, dirty: true, updatedAt: 5 };
  const b = { ...base, heard: addBuckets("", [3]), lastPosition: 10, positionAt: 1000, completedAt: 900, completedVia: "text" };
  const ab = mergeRecords(a, b);
  const ba = mergeRecords(b, a);
  assert.equal(ab.heard, ba.heard);
  assert.equal(ab.lastPosition, 40);
  assert.equal(ba.lastPosition, 40);
  assert.equal(ab.completedAt, 900);
  assert.equal(ab.dirty, true);
  assert.deepEqual(mergeRecords(ab, b), ab, "merging again changes nothing");
});

test("server items convert to records and records to sync items", () => {
  const server = fromServer({
    lectureType: "audio",
    lectureId: "abc",
    duration: 100,
    heard: addBuckets("", [1]),
    lastPosition: 12,
    positionAt: "2026-12-12T10:00:00.000Z",
    completedAt: null,
  });
  assert.equal(server.id, "audio:abc");
  assert.equal(server.positionAt, Date.parse("2026-12-12T10:00:00.000Z"));

  const item = toSyncItem({ ...server, completedVia: "text", lastPosition: 12.6 });
  assert.deepEqual(item, {
    lectureType: "audio",
    lectureId: "abc",
    duration: 100,
    heard: server.heard,
    lastPosition: 13,
    positionAt: "2026-12-12T10:00:00.000Z",
    completed: "text",
  });
});

test("cards show whichever of server and device is further along", () => {
  const record = { duration: 100, heard: addBuckets("", [0, 1, 2]), completedAt: null };
  assert.deepEqual(displayProgress({ p: 10, pos: 5, done: false }, record), { percent: 30, done: false });
  assert.deepEqual(displayProgress({ p: 95, done: true }, null), { percent: 95, done: true });
  assert.deepEqual(displayProgress(null, null), { percent: 0, done: false });
});

test("resume uses the device position first, and never for finished lectures", () => {
  assert.equal(resumePosition({ pos: 100 }, { positionAt: 1, lastPosition: 50 }), 50);
  assert.equal(resumePosition({ pos: 100 }, null), 100);
  assert.equal(resumePosition({ pos: 20 }, null), null, "too early to bother");
  assert.equal(resumePosition({ pos: 100, done: true }, null), null);
});

test("the dashboard picks this user's most recent unfinished lecture", () => {
  const r = (extra) => ({ userId: "u", title: "T", lastPosition: 100, positionAt: 1, completedAt: null, ...extra });
  const records = [r({ id: "old" }), r({ id: "new", positionAt: 9 }), r({ id: "done", positionAt: 20, completedAt: 1 }), r({ id: "other", userId: "x", positionAt: 30 })];
  assert.equal(pickContinue(records, "u").id, "new");
  assert.equal(pickContinue([], "u"), null);
});
