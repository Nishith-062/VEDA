import path from "path";
import multer from "multer";

// Temp folder for disk uploads (backend/uploads, gitignored).
// Files are deleted by the controllers once they are pushed to Cloudinary.
export const UPLOAD_DIR = path.join(process.cwd(), "uploads");

// Video lecture: single "video" file saved to disk (ffmpeg needs a file path).
export const videoUpload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname),
  }),
}).single("video");

// Audio live class: single "pdf" file saved to disk.
export const pdfUpload = multer({ dest: UPLOAD_DIR }).single("pdf");

// Recorded audio lecture: one audio file + up to 50 slide images, kept in memory.
export const audioLectureUpload = multer({ storage: multer.memoryStorage() }).fields([
  { name: "audio", maxCount: 1 },
  { name: "slides", maxCount: 50 },
]);
