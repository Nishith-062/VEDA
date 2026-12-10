import express from "express";
import AudioLiveClass from "../models/audioLiveClass.model.js";
import {
  scheduleAudioLiveClass,
  getTeacherAudioClasses,
  getAudioLiveClasses,
  startAudioClass,
  endAudioClass,
  joinAudioClass,
} from "../controllers/audioLiveClass.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { requireRole, requireOwner } from "../middleware/role.middleware.js";
import { pdfUpload } from "../middleware/upload.middleware.js";

const router = express.Router();
const teacher = [protectRoute, requireRole("Teacher")];

// Teacher (auth runs before multer so anonymous uploads never touch the disk)
router.post("/", ...teacher, pdfUpload, scheduleAudioLiveClass);
router.get("/", ...teacher, getTeacherAudioClasses);
router.post("/start/:id", ...teacher, requireOwner(AudioLiveClass), startAudioClass);
router.post("/:id/end", ...teacher, requireOwner(AudioLiveClass), endAudioClass);

// Student
router.get("/scheduleAudio", protectRoute, getAudioLiveClasses);
router.get("/:id/join", protectRoute, joinAudioClass);

export default router;
