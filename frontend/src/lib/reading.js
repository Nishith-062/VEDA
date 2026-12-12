// L2 — the reading view: a lecture as blocks of text (docs/design-learning-loop.md §L2). Pure.
//
// Audio lectures: one block per slide — its image, its notes, and what was said while it was
// on screen. Video lectures: one block per notes section (time-based parts), or per 2 minutes
// of transcript when there are no notes.

const PART_SECONDS = 120;

const textBetween = (segments, start, end) =>
  segments
    .filter((s) => s.start >= start && s.start < end)
    .map((s) => String(s.text).trim())
    .filter(Boolean)
    .join(" ");

export const buildReadingBlocks = ({ lectureType, slides = [], segments = [], notes = null }) => {
  const sections = notes?.sections || [];

  if (lectureType === "audio" && slides.length) {
    const ordered = slides
      .map((s, i) => ({ ...s, slideNumber: s.slideNumber ?? i + 1, startTime: s.startTime ?? 0 }))
      .sort((a, b) => a.startTime - b.startTime);
    return ordered.map((slide, i) => ({
      key: `slide-${slide.slideNumber}`,
      kind: "slide",
      slideNumber: slide.slideNumber,
      startTime: slide.startTime,
      imageUrl: slide.slideUrl || null,
      points: sections.find((s) => s.slideNumber === slide.slideNumber)?.points || [],
      // Anything said before the first slide's time belongs to the first slide
      text: textBetween(segments, i === 0 ? -Infinity : slide.startTime, ordered[i + 1]?.startTime ?? Infinity),
    }));
  }

  let parts = sections
    .map((s) => ({ startTime: s.startTime ?? 0, points: s.points || [] }))
    .sort((a, b) => a.startTime - b.startTime);
  if (!parts.length) {
    const last = segments.length ? segments[segments.length - 1].start : -1;
    for (let t = 0; t <= last; t += PART_SECONDS) parts.push({ startTime: t, points: [] });
  }

  return parts
    .map((part, i) => ({
      key: `part-${i}`,
      kind: "part",
      startTime: part.startTime,
      imageUrl: null,
      points: part.points,
      text: textBetween(segments, i === 0 ? -Infinity : part.startTime, parts[i + 1]?.startTime ?? Infinity),
    }))
    .filter((b) => b.points.length || b.text);
};
