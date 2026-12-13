import path from "path";
import fs from "fs";
import Lecture from "../models/videoLecture.model.js";
import { resolveTeacherCourse } from "../services/course.service.js";
import { enqueueQuietly, LANGUAGES } from "../services/aiJobs.service.js";
import { withAiStatus } from "../services/transcript.service.js";
import { withProgress } from "../services/progress.service.js";
import { withQuiz } from "../services/quiz.service.js";
import { compressVideo, uploadFileToCloudinary, removeFiles } from "../services/media.service.js";
import { UPLOAD_DIR } from "../middleware/upload.middleware.js";
import { sendServerError } from "../services/serverError.service.js";

const COMPRESSED_DIR = path.join(UPLOAD_DIR, "compressed");

// POST /api/lectures — compress the uploaded video, push it to Cloudinary, save the lecture.
export const uploadVideoLecture = async (req, res) => {
  if (!req.file)
    return res.status(400).json({ success: false, error: "No file uploaded" });

  const inputPath = req.file.path;
  const outputPath = path.join(COMPRESSED_DIR, `${Date.now()}_compressed.mp4`);

  try {
    // Before the slow compression, so a wrong course fails fast
    const { course, error } = await resolveTeacherCourse(req.user._id, req.body.course_id);
    if (error) return res.status(error.status).json({ success: false, error: error.message });

    try {
      if (!fs.existsSync(COMPRESSED_DIR)) fs.mkdirSync(COMPRESSED_DIR, { recursive: true });
      await compressVideo(inputPath, outputPath);
    } catch (err) {
      // ffmpeg is bundled, so this is almost always a broken or unsupported file
      console.error("Video compression failed:", err);
      return res.status(422).json({
        success: false,
        error: "This video couldn't be processed. Check that the file is a working .mp4 video and try again.",
      });
    }

    const compressedSize = fs.statSync(outputPath).size;
    const uploaded = await uploadFileToCloudinary(outputPath, "veda/video", "video");

    const lecture = await Lecture.create({
      faculty_id: req.user._id,
      title: req.body.title,
      originalSize: req.file.size / (1024 * 1024),
      compressedSize: compressedSize / (1024 * 1024),
      url: uploaded.url,
      course_id: course._id,
      course_name: course.course_name,
      duration: uploaded.duration,
    });

    // Transcribed later by the AI worker
    const language = LANGUAGES.includes(req.body.language) ? req.body.language : "auto";
    await enqueueQuietly("transcribe", "video", lecture._id, { language });

    res.status(200).json({ success: true, url: uploaded.url });
  } catch (err) {
    sendServerError(res, err, { success: false });
  } finally {
    removeFiles(outputPath, inputPath);
  }
};

// GET /api/lectures/video/:id — one video lecture (route checks course access).
export const getVideoLectureById = async (req, res) => {
  try {
    const { _id, title, url, duration, course_id, course_name, compressedSize, createdAt } = req.lecture;
    let [lecture] = await withAiStatus("video", [
      { _id, title, url, duration, course_id, course_name, compressedSize, createdAt },
    ]);
    if (req.user.role === "Student") [lecture] = await withProgress(req.user._id, "video", [lecture]);
    if (req.user.role === "Student") [lecture] = await withQuiz(req.user._id, "video", [lecture]);
    res.status(200).json({ data: lecture });
  } catch (err) {
    sendServerError(res, err);
  }
};
