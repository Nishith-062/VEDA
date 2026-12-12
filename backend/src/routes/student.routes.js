import express from "express";
import { protectRoute } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import { requireCourseAccess } from "../services/access.service.js";
import {
  getAudioCourses,
  getLecturesByCourse,
  getStudentCourses,
  sync,
} from "../controllers/student.controller.js";

const router = express.Router();
const student = [protectRoute, requireRole("Student")];

router.get("/courses", protectRoute, getStudentCourses);
router.get("/courses/:courseId/lectures", ...student, requireCourseAccess, getLecturesByCourse);
router.get("/audiocourses/:courseId/lectures", ...student, requireCourseAccess, getAudioCourses);
router.post("/sync", ...student, sync);

export default router;
