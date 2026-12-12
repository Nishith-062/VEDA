import express from "express";
import { uploadVideoLecture, getVideoLectureById } from "../controllers/videoLecture.controller.js";
import { uploadAudioLecture, getAudioLectureById } from "../controllers/audioLecture.controller.js";
import { getTranscript, retryAi } from "../controllers/transcript.controller.js";
import { getReview, saveTimings, publishLecture } from "../controllers/lectureReview.controller.js";
import { getNotes, updateNotes, setNotesVisibility } from "../controllers/notes.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { requireLectureAccess } from "../services/access.service.js";
import { requireRole } from "../middleware/role.middleware.js";
import { videoUpload, audioLectureUpload } from "../middleware/upload.middleware.js";

const router = express.Router();
const teacher = [protectRoute, requireRole("Teacher")];

// Reading a lecture or its AI results needs access to its course (S1).
// Students list lectures per course under /api/students/.
const canRead = [protectRoute, requireLectureAccess()];

// Video lectures
router.post("/", ...teacher, videoUpload, uploadVideoLecture);
router.get("/video/:id", protectRoute, requireLectureAccess("video"), getVideoLectureById);

// Audio + slides lectures
router.post("/upload", ...teacher, audioLectureUpload, uploadAudioLecture);
router.get("/audio/:id", protectRoute, requireLectureAccess("audio"), getAudioLectureById);

// Slide timing review (A4) — the lecture's teacher only
router.get("/audio/:id/review", ...teacher, getReview);
router.put("/audio/:id/timings", ...teacher, saveTimings);
router.post("/audio/:id/publish", ...teacher, publishLecture);

// AI results (lectureType is "audio" or "video")
router.get("/:lectureType/:id/transcript", ...canRead, getTranscript);
router.get("/:lectureType/:id/notes", ...canRead, getNotes);
router.put("/:lectureType/:id/notes", ...teacher, updateNotes);
router.post("/:lectureType/:id/notes/visibility", ...teacher, setNotesVisibility);
router.post("/:lectureType/:id/ai/retry", ...teacher, retryAi);

export default router;
