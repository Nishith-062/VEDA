// A8 — teacher insights: pure helpers for the insights page (unit-tested).

// The slide on screen at `t` seconds (the last one that started by then), or null.
export const slideAt = (slides, t) => {
  let found = null;
  for (const s of [...(slides || [])].sort((a, b) => a.startTime - b.startTime)) {
    if (s.startTime <= t) found = s;
  }
  return found;
};

// Where half of the students who started have stopped listening: the first point under 50%.
// → { t, slideNumber? } or null when most students listen to the end.
export const stopPoint = (curve, slides) => {
  const point = (curve || []).find((p) => p.p < 50);
  if (!point) return null;
  const slide = slideAt(slides, point.t);
  return { t: point.t, ...(slide ? { slideNumber: slide.slideNumber } : {}) };
};

// SVG coordinates for the curve: x by time (0..duration), y by share (100% at the top).
export const toXY = (curve, duration, { width, height, left = 0, top = 0 }) => {
  const span = Math.max(duration || 0, curve.at(-1)?.t || 0, 1);
  return curve.map((p) => ({
    x: left + (p.t / span) * width,
    y: top + (1 - p.p / 100) * height,
  }));
};

export const linePath = (xy) => xy.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

// Index of the point closest to `x` (for the hover crosshair).
export const nearestIndex = (xy, x) => {
  let best = 0;
  for (let i = 1; i < xy.length; i++) if (Math.abs(xy[i].x - x) < Math.abs(xy[best].x - x)) best = i;
  return best;
};

// Students sorted by a column; missing values (no score, never active) always go last.
const VALUE = {
  name: (s) => s.name?.toLowerCase() ?? null,
  completed: (s) => s.completed,
  lastActive: (s) => (s.lastActive ? new Date(s.lastActive).getTime() : null),
  avgScore: (s) => s.avgScore,
};
export const sortStudents = (students, column = "name", direction = "asc") => {
  const value = VALUE[column] || VALUE.name;
  const sign = direction === "desc" ? -1 : 1;
  return [...students].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === null || va === undefined) return vb === null || vb === undefined ? 0 : 1;
    if (vb === null || vb === undefined) return -1;
    return (va < vb ? -1 : va > vb ? 1 : 0) * sign;
  });
};

export const needsAttention = (students) => students.filter((s) => s.attention?.length > 0);

// Whole days between `date` and `now` (0 = today), or null.
export const daysAgo = (date, now = new Date()) =>
  date ? Math.max(0, Math.floor((new Date(now) - new Date(date)) / (24 * 60 * 60 * 1000))) : null;
