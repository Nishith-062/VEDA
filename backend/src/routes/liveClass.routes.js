import express from "express";
import LiveClass from "../models/liveClass.model.js";
import {
  scheduleClass,
  startClass,
  endClass,
  getClasses,
  joinClass,
  getTeacherClasses,
} from "../controllers/liveClass.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { requireRole, requireOwner } from "../middleware/role.middleware.js";

const router = express.Router();
const teacher = [protectRoute, requireRole("Teacher")];

// Teacher
router.get("/", ...teacher, getTeacherClasses);
router.post("/", ...teacher, scheduleClass);
router.post("/:id/start", ...teacher, requireOwner(LiveClass), startClass);
router.post("/:id/end", ...teacher, requireOwner(LiveClass), endClass);

// Student
router.get("/schedule", protectRoute, getClasses);
router.get("/:id/join", protectRoute, joinClass);

export default router;
