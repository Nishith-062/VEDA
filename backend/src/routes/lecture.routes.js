import express from "express";
import { uploadVideoLecture, getVideoLectures } from "../controllers/videoLecture.controller.js";
import {
  uploadAudioLecture,
  getAudioLectures,
  getAudioLectureById,
} from "../controllers/audioLecture.controller.js";
import { getTranscript, retryAi } from "../controllers/transcript.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import { videoUpload, audioLectureUpload } from "../middleware/upload.middleware.js";

const router = express.Router();
const teacher = [protectRoute, requireRole("Teacher")];

// Video lectures
router.post("/", ...teacher, videoUpload, uploadVideoLecture);
router.get("/", getVideoLectures);

// Audio + slides lectures
router.post("/upload", ...teacher, audioLectureUpload, uploadAudioLecture);
router.get("/audio", getAudioLectures);
router.get("/audio/:id", getAudioLectureById);

// AI results (lectureType is "audio" or "video")
router.get("/:lectureType/:id/transcript", protectRoute, getTranscript);
router.post("/:lectureType/:id/ai/retry", ...teacher, retryAi);

export default router;
