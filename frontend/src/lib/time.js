export { formatTime } from "./transcriptSearch.js";

// "75", "1:15" or "1:01:15" → seconds; null if it isn't a valid time.
export const parseTime = (text) => {
  const parts = String(text).trim().split(":");
  if (!parts.length || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  return parts.map(Number).reduce((total, p) => total * 60 + p, 0);
};
