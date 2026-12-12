import path from "node:path";
import { alignSlides as align } from "../lib/align.js";

// A4: slide images + transcript → suggested start time per slide (+ confidence).
export default async function alignSlides({ inputs, workDir, tools, signal }) {
  const texts = [];
  for (const slide of inputs.slides) {
    const raw = path.join(workDir, `slide-${slide.slideNumber}`);
    const png = `${raw}.png`;
    try {
      await tools.download(slide.slideUrl, raw, { signal });
      await tools.toPng(raw, png, { signal }); // slides are stored as WebP
      texts.push(await tools.readSlideText(png));
    } catch (err) {
      if (signal?.aborted) throw err;
      texts.push(""); // unreadable slide: placed between its neighbours, low confidence
    }
  }

  const duration = inputs.segments.length ? inputs.segments[inputs.segments.length - 1].end : 0;
  const slides = align(texts, inputs.segments, { duration }).map((s, i) => ({
    ...s,
    slideNumber: inputs.slides[i].slideNumber,
  }));
  return { result: { slides, ocrCharacters: texts.reduce((n, t) => n + t.length, 0) } };
}
