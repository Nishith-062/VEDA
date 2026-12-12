import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Headphones, ImageOff } from "lucide-react";
import { formatTime } from "../../lib/time";

const MIN_READ_MS = 15 * 1000; // reaching the end only counts after reading for a while

// L2 — a lecture as text: per slide (or part) its image, notes and what was said.
// Reaching the end calls onReachedEnd once (marks the lecture completed, via "text").
// focusTime (seconds, e.g. from a quiz's "Listen to this part") scrolls to the block it falls in.
export default function ReadingView({ blocks, notes, onListenFrom, listenLabel, onReachedEnd, focusTime }) {
  const { t } = useTranslation();
  const endRef = useRef(null);
  const articleRef = useRef(null);

  useEffect(() => {
    if (!(focusTime > 0) || !blocks.length) return;
    const target = [...blocks].reverse().find((b) => b.startTime <= focusTime) || blocks[0];
    articleRef.current?.querySelector(`[data-block="${target.key}"]`)?.scrollIntoView({ block: "start" });
  }, [focusTime, blocks]);

  useEffect(() => {
    const target = endRef.current;
    if (!target || !blocks.length || !onReachedEnd || typeof IntersectionObserver === "undefined") return;
    const openedAt = Date.now();
    let visible = false;
    let fired = false;
    let timer = null;
    const fire = () => {
      if (visible && !fired) {
        fired = true;
        onReachedEnd();
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) return;
      const wait = MIN_READ_MS - (Date.now() - openedAt);
      if (wait <= 0) fire();
      else timer = setTimeout(fire, wait);
    });
    observer.observe(target);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [blocks, onReachedEnd]);

  return (
    <article ref={articleRef} className="max-w-3xl mx-auto space-y-6" data-testid="reading-view">
      {notes?.summary && (
        <section className="bg-white rounded-xl border p-5">
          <h2 className="font-semibold text-gray-800 mb-2">{t("summary")}</h2>
          <p className="text-gray-800 whitespace-pre-line">{notes.summary}</p>
          {notes.keyPoints?.length > 0 && (
            <>
              <h3 className="font-medium text-gray-700 mt-4 mb-1">{t("keyPoints")}</h3>
              <ul className="list-disc pl-5 space-y-1 text-gray-800">
                {notes.keyPoints.map((p, i) => <li key={i}>{p}</li>)}
              </ul>
            </>
          )}
          <p className="mt-3 text-xs text-gray-400">{notes.editedByTeacher ? t("notesEditedByTeacher") : t("notesAiNote")}</p>
        </section>
      )}

      {blocks.map((block) => (
        <section key={block.key} data-block={block.key} className="bg-white rounded-xl border p-5 scroll-mt-4" data-testid="reading-block">
          <header className="flex items-center justify-between gap-3 mb-3">
            <h2 className="font-semibold text-gray-800">
              {block.kind === "slide" ? t("slideN", { n: block.slideNumber }) : t("partAt", { time: formatTime(block.startTime) })}
            </h2>
            <span className="flex items-center gap-2">
              <span className="text-xs text-gray-500">{formatTime(block.startTime)}</span>
              {onListenFrom && (
                <button
                  type="button"
                  onClick={() => onListenFrom(block.startTime)}
                  className="flex items-center gap-1 text-xs px-2 py-1 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                >
                  <Headphones className="w-3.5 h-3.5" /> {listenLabel}
                </button>
              )}
            </span>
          </header>

          {block.kind === "slide" &&
            (block.imageUrl ? (
              <img src={block.imageUrl} alt={t("slideN", { n: block.slideNumber })} loading="lazy" className="w-full rounded-lg border mb-3" />
            ) : (
              <p className="flex items-center gap-2 text-xs text-gray-400 mb-3">
                <ImageOff className="w-4 h-4" /> {t("slideNotDownloaded")}
              </p>
            ))}

          {block.points.length > 0 && (
            <ul className="list-disc pl-5 space-y-1 text-gray-900 mb-3">
              {block.points.map((p, i) => <li key={i}>{p}</li>)}
            </ul>
          )}
          {block.text && (
            <>
              <h3 className="text-xs font-medium uppercase tracking-wide text-gray-400 mb-1">{t("whatWasSaid")}</h3>
              <p className="text-gray-700 leading-relaxed">{block.text}</p>
            </>
          )}
        </section>
      ))}

      {blocks.length === 0 && <p className="text-center text-gray-500">{t("nothingToRead")}</p>}
      <div ref={endRef} aria-hidden="true" className="h-1" />
    </article>
  );
}
