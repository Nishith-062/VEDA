import fs from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const MAX_BYTES = 1024 * 1024 * 1024; // 1 GB safety limit

// Streams a URL to disk (never holds the whole file in memory).
export const download = async (url, dest, { signal } = {}) => {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${url}`);
  if (Number(res.headers.get("content-length")) > MAX_BYTES) throw new Error("Media file is too large");
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(dest), { signal });
  return dest;
};
