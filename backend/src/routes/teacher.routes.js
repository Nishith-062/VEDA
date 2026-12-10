import express from "express";
import { getMyCourses } from "../controllers/teacher.controller.js";
import { getTeacherLectures } from "../controllers/transcript.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";

const router = express.Router();

router.use(protectRoute, requireRole("Teacher"));

router.get("/courses", getMyCourses);
router.get("/lectures", getTeacherLectures);

export default router;
