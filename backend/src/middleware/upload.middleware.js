import path from "path";
import multer from "multer";

// Temp folder for uploads (backend/uploads, gitignored).
// Controllers delete files once they are pushed to Cloudinary.
export const UPLOAD_DIR = path.join(process.cwd(), "uploads");

const MB = 1024 * 1024;

const diskStorage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}-${file.originalname}`),
});

// Turns multer's errors (e.g. file too large) into a 400 instead of a 500.
const withErrors = (upload) => (req, res, next) =>
  upload(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      const message = err.code === "LIMIT_FILE_SIZE" ? "File is too large." : err.message;
      return res.status(400).json({ message, error: message });
    }
    next(err);
  });

// Video lecture: single "video" file on disk (ffmpeg needs a file path).
export const videoUpload = withErrors(
  multer({ storage: diskStorage, limits: { fileSize: 500 * MB } }).single("video")
);

// Audio live class: single "pdf" file on disk.
export const pdfUpload = withErrors(
  multer({ storage: diskStorage, limits: { fileSize: 50 * MB } }).single("pdf")
);

// AI worker results: "result" (JSON file, e.g. a transcript) + optional "file" (e.g. transcoded audio).
export const workerResultUpload = withErrors(
  multer({ storage: diskStorage, limits: { fileSize: 200 * MB } }).fields([
    { name: "result", maxCount: 1 },
    { name: "file", maxCount: 1 },
  ])
);

// Recorded audio lecture: one audio file + up to 50 slide images, on disk.
// (Kept off the heap: an hour of uploaded audio can be 50-100 MB.)
export const audioLectureUpload = withErrors(
  multer({ storage: diskStorage, limits: { fileSize: 200 * MB } }).fields([
    { name: "audio", maxCount: 1 },
    { name: "slides", maxCount: 50 },
  ])
);
