// Offline transcript search (docs/design.md, A3). Runs entirely on the phone: no network,
// no AI, no library. Works for English and Hindi (Devanagari) text.

// Lower-case, Unicode-normalised, punctuation (including the Devanagari danda । ॥) removed.
export const normalize = (text) =>
  String(text || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

export const queryTerms = (query) => normalize(query).split(" ").filter(Boolean);

// Finds segments where every query word appears within `window` consecutive segments
// (a sentence often spans two segments). Best matches first.
// Returns [{ index, start, text, score }].
export const searchSegments = (segments, query, { window = 3, limit = 50 } = {}) => {
  const terms = queryTerms(query);
  if (!terms.length || !segments?.length) return [];
  const norm = segments.map((s) => normalize(s.text));

  const results = [];
  for (let i = 0; i < segments.length; i++) {
    if (!terms.some((t) => norm[i].includes(t))) continue; // a result starts at a matching segment
    const nearby = norm.slice(i, i + window).join(" ");
    if (!terms.every((t) => nearby.includes(t))) continue;
    const score = terms.reduce((n, t) => n + (norm[i].includes(t) ? 2 : 1), 0);
    results.push({ index: i, start: segments[i].start, text: segments[i].text, score });
  }
  return results.sort((a, b) => b.score - a.score || a.start - b.start).slice(0, limit);
};

// Splits text into [{ text, hit }] parts for highlighting the query words.
export const highlightParts = (text, query) => {
  const terms = queryTerms(query);
  if (!terms.length) return [{ text, hit: false }];
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "giu");
  return String(text)
    .split(re)
    .filter(Boolean)
    .map((part) => ({ text: part, hit: terms.includes(part.normalize("NFC").toLowerCase()) }));
};

export const formatTime = (seconds) => {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};
