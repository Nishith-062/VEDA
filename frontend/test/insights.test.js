import { test } from "node:test";
import assert from "node:assert/strict";
import { slideAt, stopPoint, toXY, linePath, nearestIndex, sortStudents, needsAttention, daysAgo } from "../src/lib/insights.js";

const slides = [{ slideNumber: 1, startTime: 0 }, { slideNumber: 2, startTime: 50 }, { slideNumber: 3, startTime: 90 }];

test("where students stop: the first point under half, with its slide", () => {
  assert.equal(slideAt(slides, 60).slideNumber, 2);
  assert.equal(slideAt([], 60), null);
  const curve = [{ t: 0, p: 100 }, { t: 40, p: 80 }, { t: 60, p: 45 }, { t: 100, p: 30 }];
  assert.deepEqual(stopPoint(curve, slides), { t: 60, slideNumber: 2 });
  assert.deepEqual(stopPoint(curve, []), { t: 60 });
  assert.equal(stopPoint([{ t: 0, p: 100 }, { t: 10, p: 90 }], slides), null);
});

test("curve coordinates, path and the nearest point to the pointer", () => {
  const xy = toXY([{ t: 0, p: 100 }, { t: 50, p: 50 }, { t: 100, p: 0 }], 100, { width: 200, height: 100, left: 10, top: 5 });
  assert.deepEqual(xy, [{ x: 10, y: 5 }, { x: 110, y: 55 }, { x: 210, y: 105 }]);
  assert.equal(linePath(xy), "M10.0 5.0 L110.0 55.0 L210.0 105.0");
  assert.equal(nearestIndex(xy, 140), 1);
  assert.equal(nearestIndex(xy, 999), 2);
});

test("sorting students keeps missing values last", () => {
  const list = [
    { name: "Chitra", completed: 0, avgScore: null, lastActive: null },
    { name: "asha", completed: 3, avgScore: 90, lastActive: "2026-12-10" },
    { name: "Bilal", completed: 1, avgScore: 40, lastActive: "2026-12-11" },
  ];
  assert.deepEqual(sortStudents(list).map((s) => s.name), ["asha", "Bilal", "Chitra"]);
  assert.deepEqual(sortStudents(list, "avgScore", "desc").map((s) => s.name), ["asha", "Bilal", "Chitra"]);
  assert.deepEqual(sortStudents(list, "avgScore", "asc").map((s) => s.name), ["Bilal", "asha", "Chitra"]);
  assert.deepEqual(sortStudents(list, "lastActive", "desc").map((s) => s.name), ["Bilal", "asha", "Chitra"]);
  assert.deepEqual(needsAttention([{ attention: ["behind"] }, { attention: [] }]).length, 1);
});

test("days ago", () => {
  assert.equal(daysAgo("2026-12-10T10:00:00Z", "2026-12-12T09:00:00Z"), 1);
  assert.equal(daysAgo(null), null);
});
