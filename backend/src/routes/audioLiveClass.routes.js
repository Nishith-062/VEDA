import express from "express";
import {
  scheduleAudioLiveClass,
  getTeacherAudioClasses,
  getAudioLiveClasses,
  startAudioClass,
  endAudioClass,
  joinAudioClass,
} from "../controllers/audioLiveClass.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { pdfUpload } from "../middleware/upload.middleware.js";

const router = express.Router();

// Teacher
router.post("/", pdfUpload, protectRoute, scheduleAudioLiveClass);
router.get("/", protectRoute, getTeacherAudioClasses);
router.post("/start/:id", protectRoute, startAudioClass);
router.post("/:id/end", protectRoute, endAudioClass);

// Student
router.get("/scheduleAudio", protectRoute, getAudioLiveClasses);
router.get("/:id/join", protectRoute, joinAudioClass);

export default router;
