// L2 — download choices and their sizes (docs/design-learning-loop.md §L2). Pure functions.
//
//   full   → audio/video + slides + transcript + notes
//   slides → slides + transcript + notes (audio lectures only)
//   text   → transcript + notes
//
// Parts stored on the device: { media, slides }. Records saved before Phase 6 have no
// `parts` and are full downloads.

export const MB = 1024 * 1024;
// Text is sent gzipped. Measured: a 1-hour transcript (9,000 words, 600 segments) is ~73 KB of
// JSON but ~29 KB gzipped, i.e. ~3.3 bytes per word — rounded up here.
const BYTES_PER_WORD = 4;
const TRANSCRIPT_OVERHEAD = 1024;
const NOTES_BYTES = 3 * 1024; // notes are capped at ~10 KB of text; most are far smaller
const SLIDE_ESTIMATE = 60 * 1024; // per WebP slide, when the real size isn't known yet
const QUIZ_BYTES_PER_QUESTION = 400; // a practice question with options and explanation, as JSON

const transcriptReady = (lecture) => lecture?.transcript?.status === "ready";
const notesReady = (lecture) => lecture?.notes?.status === "ready" && !lecture.notes.hidden;

export const hasText = (lecture) => transcriptReady(lecture) || notesReady(lecture);

export const textBytes = (lecture) =>
  (transcriptReady(lecture) ? (lecture.transcript.words || 0) * BYTES_PER_WORD + TRANSCRIPT_OVERHEAD : 0) +
  (notesReady(lecture) ? NOTES_BYTES : 0) +
  (lecture?.quiz?.questions ? lecture.quiz.questions * QUIZ_BYTES_PER_QUESTION : 0);

// Size of the media and slides of a lecture: { bytes, approx }
export const mediaSize = (lectureType, lecture, { usesOriginalAudio = false } = {}) => {
  if (lectureType === "video") {
    return lecture.compressedSize ? { bytes: lecture.compressedSize * MB, approx: false } : { bytes: null, approx: true };
  }
  if (!usesOriginalAudio && lecture.audioBytes) return { bytes: lecture.audioBytes, approx: false };
  // originalSize is the whole upload (audio + slides) in MB: an upper bound for the audio
  return lecture.originalSize ? { bytes: lecture.originalSize * MB, approx: true } : { bytes: null, approx: true };
};

export const slidesSize = (lecture) =>
  lecture.slideBytes
    ? { bytes: lecture.slideBytes, approx: false }
    : { bytes: (lecture.slides?.length || 0) * SLIDE_ESTIMATE, approx: true };

const sum = (...sizes) => ({
  bytes: sizes.some((s) => s.bytes == null) ? null : sizes.reduce((n, s) => n + s.bytes, 0),
  approx: sizes.some((s) => s.approx),
});

// The options to offer, in menu order: [{ key, parts, bytes, approx }]
export const downloadOptions = (lectureType, lecture, opts = {}) => {
  const text = { bytes: textBytes(lecture), approx: true };
  const media = mediaSize(lectureType, lecture, opts);
  const options = [];

  if (lectureType === "audio") {
    const slides = slidesSize(lecture);
    options.push({ key: "full", parts: { media: true, slides: true }, ...sum(media, slides, text) });
    if (lecture.slides?.length) options.push({ key: "slides", parts: { media: false, slides: true }, ...sum(slides, text) });
  } else {
    options.push({ key: "full", parts: { media: true, slides: true }, ...sum(media, text) });
  }
  if (hasText(lecture)) options.push({ key: "text", parts: { media: false, slides: false }, ...text });
  return options;
};

// navigator.connection says the network is slow or the user asked to save data
export const isSlowConnection = (connection) =>
  !!connection && (connection.saveData === true || ["slow-2g", "2g"].includes(connection.effectiveType));

export const defaultOptionKey = (options, connection) =>
  isSlowConnection(connection) && options.some((o) => o.key === "text") ? "text" : "full";

// What is on the device for a stored record (null = nothing saved)
export const storedParts = (record) => (record ? record.parts || { media: true, slides: true } : null);

export const isFull = (lectureType, parts) => !!parts?.media && (lectureType === "video" || !!parts.slides);

// Bytes still to download to make a stored lecture full
export const upgradeSize = (lectureType, lecture, parts, opts = {}) => {
  const missing = [];
  if (!parts?.media) missing.push(mediaSize(lectureType, lecture, opts));
  if (lectureType === "audio" && !parts?.slides) missing.push(slidesSize(lecture));
  return missing.length ? sum(...missing) : { bytes: 0, approx: false };
};

export const formatBytes = (bytes, approx = false) => {
  if (bytes == null) return "?";
  const text =
    bytes >= MB ? `${(bytes / MB).toFixed(bytes >= 10 * MB ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return approx ? `~${text}` : text;
};
