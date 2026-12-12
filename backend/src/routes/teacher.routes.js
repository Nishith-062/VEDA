import express from "express";
import { getMyCourses, getCourseInsights, getLectureInsights } from "../controllers/teacher.controller.js";
import { getTeacherLectures } from "../controllers/transcript.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";

const router = express.Router();

router.use(protectRoute, requireRole("Teacher"));

router.get("/courses", getMyCourses);
router.get("/lectures", getTeacherLectures);

// Insights (A8): progress and quiz results of the teacher's own courses
router.get("/courses/:courseId/insights", getCourseInsights);
router.get("/lectures/:lectureType/:id/insights", getLectureInsights);

export default router;
