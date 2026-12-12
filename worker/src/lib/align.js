// A4 — automatic slide timing without an AI model (docs/design.md, A4).
//
// 1. Turn each slide's OCR text and each transcript segment into TF-IDF word vectors and
//    score every slide against every segment (cosine similarity), lightly smoothed with the
//    neighbouring segments so a short "now, the next topic" line still counts.
// 2. Assign segments to slides with dynamic programming so slide numbers never go
//    backwards, maximising total similarity. Skipping a slide costs a small penalty.
// 3. A slide starts at its first segment. Slides that got no segments (diagrams, skipped)
//    are placed between their neighbours and marked low-confidence for the teacher.

const STOPWORDS = new Set(
  (
    "the a an and or of to in on for is are was were be been it this that these those with as at by from " +
    "we you they he she i our your their its so then than there here what which who how when where why " +
    "will can do does did not no yes but if into about also just very more most some any all each one two " +
    "has have had let lets now today next part look see okay ok class " +
    "है हैं था थी थे का की के में और को से यह वह ये वो एक पर भी हम आप तो ही कर कि जो इस उस ने रहा रही रहे गया"
  ).split(" ")
);

const normalize = (text) =>
  String(text || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ");

// Very light English stemming so "chloroplasts" matches "chloroplast"
const stem = (w) => (/^[a-z]+$/.test(w) && w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w);

export const tokenize = (text) =>
  normalize(text)
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w) && !/^\d+$/.test(w))
    .map(stem);

const tfidfVectors = (docs) => {
  const df = new Map();
  for (const doc of docs) for (const w of new Set(doc)) df.set(w, (df.get(w) || 0) + 1);
  const n = docs.length;
  return docs.map((doc) => {
    const tf = new Map();
    for (const w of doc) tf.set(w, (tf.get(w) || 0) + 1);
    const vec = new Map();
    let norm = 0;
    for (const [w, c] of tf) {
      const v = (1 + Math.log(c)) * Math.log(1 + n / df.get(w));
      vec.set(w, v);
      norm += v * v;
    }
    return { vec, norm: Math.sqrt(norm) };
  });
};

const cosine = (a, b) => {
  if (!a.norm || !b.norm) return 0;
  const [small, large] = a.vec.size < b.vec.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [w, v] of small.vec) dot += v * (large.vec.get(w) || 0);
  return dot / (a.norm * b.norm);
};

const SKIP_PENALTY = 0.05; // per skipped slide
const NEIGHBOUR_WEIGHT = 0.25; // share of a neighbouring segment's similarity that is borrowed

// slideTexts: string[] (one per slide, in order); segments: [{ start, end, text }]
// Returns [{ slideNumber, startTime, confidence }] with startTime non-decreasing.
export const alignSlides = (slideTexts, segments, { duration } = {}) => {
  const n = slideTexts.length;
  const m = segments.length;
  const total = duration || (m ? segments[m - 1].end : 0);
  const even = (i) => Math.round((i * total) / Math.max(1, n));
  if (n === 0) return [];
  if (m === 0) return slideTexts.map((_, i) => ({ slideNumber: i + 1, startTime: even(i), confidence: 0 }));

  const segDocs = segments.map((s) => tokenize(s.text));
  const slideDocs = slideTexts.map(tokenize);
  const vectors = tfidfVectors([...slideDocs, ...segDocs]);
  const slideVec = vectors.slice(0, n);
  const segVec = vectors.slice(n);
  const raw = slideVec.map((sv) => segVec.map((gv) => cosine(sv, gv)));
  const sim = raw.map((row) =>
    row.map((v, j) => v + NEIGHBOUR_WEIGHT * ((row[j - 1] || 0) + (row[j + 1] || 0)))
  );

  // dp[j][i]: best score with segment j on slide i; back[j][i]: slide of segment j-1
  const dp = Array.from({ length: m }, () => new Float64Array(n).fill(-Infinity));
  const back = Array.from({ length: m }, () => new Int32Array(n).fill(-1));
  dp[0][0] = sim[0][0];
  for (let i = 1; i < n; i++) dp[0][i] = sim[i][0] - SKIP_PENALTY * i; // started late
  for (let j = 1; j < m; j++) {
    for (let i = 0; i < n; i++) {
      let best = dp[j - 1][i];
      let from = i;
      for (let k = 0; k < i; k++) {
        const score = dp[j - 1][k] - SKIP_PENALTY * (i - k - 1);
        if (score > best) {
          best = score;
          from = k;
        }
      }
      dp[j][i] = best + sim[i][j];
      back[j][i] = from;
    }
  }

  // Prefer finishing near the last slide
  let last = 0;
  for (let i = 1; i < n; i++) {
    if (dp[m - 1][i] - SKIP_PENALTY * (n - 1 - i) > dp[m - 1][last] - SKIP_PENALTY * (n - 1 - last)) last = i;
  }
  const assign = new Int32Array(m);
  assign[m - 1] = last;
  for (let j = m - 1; j > 0; j--) assign[j - 1] = back[j][assign[j]];

  // Start time + confidence per slide
  const starts = new Array(n).fill(null);
  const confidence = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const mine = [];
    for (let j = 0; j < m; j++) if (assign[j] === i) mine.push(j);
    if (!mine.length || !slideDocs[i].length) continue;
    starts[i] = segments[mine[0]].start;
    // Share of this slide's segments for which it is the best-matching slide, scaled by
    // how strong the best match is
    const wins = mine.filter((j) => sim[i][j] > 0 && sim.every((row, k) => k === i || row[j] <= sim[i][j])).length;
    const strength = Math.min(1, Math.max(...mine.map((j) => sim[i][j])) / 0.25);
    confidence[i] = Math.round((wins / mine.length) * strength * 100) / 100;
  }
  starts[0] = 0;

  // Matching found almost nothing (e.g. no readable slide text): fall back to even spacing
  const matched = starts.filter((s) => s !== null).length;
  if (matched <= 1 && n > 1) {
    return slideTexts.map((_, i) => ({ slideNumber: i + 1, startTime: even(i), confidence: 0 }));
  }

  // Place unmatched slides between their matched neighbours
  for (let i = 1; i < n; i++) {
    if (starts[i] !== null && starts[i] >= starts[i - 1]) continue;
    let next = i + 1;
    while (next < n && starts[next] === null) next++;
    const from = starts[i - 1];
    const to = next < n ? starts[next] : Math.max(from, total);
    const gap = next - (i - 1);
    for (let k = i; k < next; k++) {
      starts[k] = Math.round(from + ((to - from) * (k - (i - 1))) / gap);
      confidence[k] = 0;
    }
    i = next - 1;
  }

  return starts.map((s, i) => ({ slideNumber: i + 1, startTime: Math.round(s * 10) / 10, confidence: confidence[i] }));
};
