import path from "node:path";
import { createWorker } from "tesseract.js";

// Slide text recognition with tesseract.js (Tesseract compiled to WebAssembly: no install).
// English + Hindi language data (~15 MB) is downloaded once and cached in TESSDATA_DIR.
let workerPromise = null;

const getWorker = () => {
  if (!workerPromise) {
    const cachePath = path.resolve(process.env.TESSDATA_DIR || "models/tessdata");
    workerPromise = createWorker(["eng", "hin"], 1, { cachePath, logger: () => {} });
  }
  return workerPromise;
};

// imagePath: a PNG/JPEG file. Returns the recognised text ("" if none).
export const readSlideText = async (imagePath) => {
  const worker = await getWorker();
  const { data } = await worker.recognize(imagePath);
  return (data.text || "").trim();
};

export const closeOcr = async () => {
  if (workerPromise) {
    const w = await workerPromise;
    workerPromise = null;
    await w.terminate();
  }
};
