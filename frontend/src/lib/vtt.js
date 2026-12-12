// Transcript segments → WebVTT captions, built on the device so captions work offline
// and need no extra download (same output as the backend's ?format=vtt).
const stamp = (sec) => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0");
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
  return `${h}:${m}:${s}.${String(ms % 1000).padStart(3, "0")}`;
};

export const toVtt = (segments = []) => {
  const cues = segments.map(
    (s, i) => `${i + 1}\n${stamp(s.start)} --> ${stamp(s.end)}\n${String(s.text).replace(/-->/g, "→")}`
  );
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
};
