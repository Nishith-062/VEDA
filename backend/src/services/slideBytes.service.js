// Total size of a lecture's slide images, read with HEAD requests (no image is downloaded).
// Used to show download sizes before a student downloads (L2, docs/design-learning-loop.md).
// Returns the total in bytes, or null if any slide's size can't be read.
export const measureSlideBytes = async (slides, fetchImpl = fetch) => {
  let total = 0;
  for (const slide of slides || []) {
    try {
      const res = await fetchImpl(slide.slideUrl, { method: "HEAD" });
      const size = Number(res.headers.get("content-length"));
      if (!res.ok || !Number.isFinite(size) || size <= 0) return null;
      total += size;
    } catch {
      return null;
    }
  }
  return total;
};
