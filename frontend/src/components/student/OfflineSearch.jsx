import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { getAllStoredTranscripts } from "../../lib/videoDB";
import { searchSegments, highlightParts, formatTime } from "../../lib/transcriptSearch";

const MAX_PER_LECTURE = 5;

// Searches the transcripts of every downloaded lecture, with no network.
// onOpen({ lectureType, lectureId, start }) is called when a result is tapped.
export default function OfflineSearch({ onOpen }) {
  const { t } = useTranslation();
  const [transcripts, setTranscripts] = useState([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    getAllStoredTranscripts()
      .then((list) => setTranscripts(list || []))
      .catch(() => setTranscripts([]));
  }, []);

  const groups = useMemo(() => {
    if (!query.trim()) return [];
    return transcripts
      .map((tr) => ({ tr, hits: searchSegments(tr.segments, query, { limit: MAX_PER_LECTURE }) }))
      .filter((g) => g.hits.length)
      .sort((a, b) => b.hits[0].score - a.hits[0].score);
  }, [transcripts, query]);

  if (!transcripts.length) return null;

  return (
    <section className="mb-8">
      <div className="relative max-w-xl">
        <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchDownloads")}
          aria-label={t("searchDownloads")}
          className="w-full pl-9 pr-3 py-2.5 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
        />
      </div>

      {query.trim() && (
        <div className="mt-4 space-y-4">
          {groups.length === 0 && <p className="text-gray-500 text-sm">{t("noMatches")}</p>}
          {groups.map(({ tr, hits }) => (
            <div key={tr.id} className="bg-white border rounded-xl p-4">
              <h3 className="font-semibold text-gray-800 mb-2">{tr.title || t("untitledLecture")}</h3>
              <ul className="space-y-1 text-sm">
                {hits.map((h) => (
                  <li key={h.index}>
                    <button
                      onClick={() => onOpen({ lectureType: tr.lectureType, lectureId: tr.lectureId, start: h.start })}
                      className="w-full text-left flex gap-2 rounded px-2 py-1 hover:bg-indigo-50"
                    >
                      <span className="text-indigo-600 tabular-nums shrink-0">{formatTime(h.start)}</span>
                      <span>
                        {highlightParts(h.text, query).map((p, i) =>
                          p.hit ? <mark key={i} className="bg-yellow-200 rounded px-0.5">{p.text}</mark> : <span key={i}>{p.text}</span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
