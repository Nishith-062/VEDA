import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search, FileText } from "lucide-react";
import { searchSegments, highlightParts, formatTime } from "../../lib/transcriptSearch";

// Transcript under the audio player: follows playback, tap a line to jump there,
// and search inside the lecture (works offline).
export default function TranscriptPanel({ segments, currentTime, onSeek }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const listRef = useRef(null);

  const results = useMemo(() => searchSegments(segments, query), [segments, query]);
  const searching = query.trim().length > 0;

  // Index of the segment being spoken now
  const activeIndex = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < segments.length; i++) {
      if (segments[i].start <= currentTime) idx = i;
      else break;
    }
    return idx;
  }, [segments, currentTime]);

  // Keep the spoken line visible inside the panel (without scrolling the whole page)
  useEffect(() => {
    if (searching || activeIndex < 0 || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-index="${activeIndex}"]`);
    if (el) listRef.current.scrollTop = el.offsetTop - listRef.current.offsetTop - 40;
  }, [activeIndex, searching]);

  return (
    <div className="bg-white rounded-xl shadow-xl p-6 border border-gray-200">
      <h2 className="text-xl font-semibold text-gray-800 border-b pb-2 mb-4 flex items-center">
        <FileText className="inline w-5 h-5 mr-2 text-blue-600" />
        {t("transcript")}
      </h2>

      <div className="relative mb-3">
        <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchThisLecture")}
          aria-label={t("searchThisLecture")}
          className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
        />
      </div>

      <div ref={listRef} className="max-h-80 overflow-y-auto space-y-1 text-sm">
        {searching && results.length === 0 && <p className="text-gray-500">{t("noMatches")}</p>}

        {(searching ? results : segments.map((s, index) => ({ ...s, index }))).map((s) => (
          <button
            key={s.index}
            data-index={s.index}
            onClick={() => onSeek(s.start)}
            className={`w-full text-left flex gap-2 rounded px-2 py-1 hover:bg-blue-50 ${
              !searching && s.index === activeIndex ? "bg-blue-100" : ""
            }`}
          >
            <span className="text-blue-600 tabular-nums shrink-0">{formatTime(s.start)}</span>
            <span className="text-gray-800">
              {highlightParts(s.text, query).map((p, i) =>
                p.hit ? (
                  <mark key={i} className="bg-yellow-200 rounded px-0.5">{p.text}</mark>
                ) : (
                  <span key={i}>{p.text}</span>
                )
              )}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-gray-400">{t("autoTranscriptNote")}</p>
    </div>
  );
}
