// Lecture audio is stored as speech-optimised Opus/WebM (~11 MB per hour). Some browsers
// (notably older iOS Safari) can't play it; those get the originally uploaded file instead.

let opusSupport;
export const canPlayOpus = () => {
  if (opusSupport === undefined) {
    const probe = typeof document !== "undefined" ? document.createElement("audio") : null;
    opusSupport = !!probe && probe.canPlayType('audio/webm; codecs="opus"') !== "";
  }
  return opusSupport;
};

// Picks the URL this browser should download/play for an audio lecture.
export const pickAudioUrl = (lecture) => {
  if (!lecture?.audio) return null;
  const isOpus = lecture.audioMime?.includes("opus");
  if (isOpus && lecture.audioOriginal && !canPlayOpus()) return lecture.audioOriginal;
  return lecture.audio;
};
