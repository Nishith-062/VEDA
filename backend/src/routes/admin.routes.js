import express from "express";
import {
  getDepartments,
  getDepartmentDetails,
  createDepartment,
  createStudent,
  createTeacher,
  createCourse,
  deleteStudent,
  deleteTeacher,
  getPendingTeachers,
  approveTeacher,
  rejectTeacher,
  inviteAdmin,
} from "../controllers/admin.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";

const router = express.Router();

// Every admin route requires a logged-in Admin
router.use(protectRoute, requireRole("Admin"));

// Departments
router.get("/departments", getDepartments);
router.get("/departments/:id", getDepartmentDetails);
router.post("/departments", createDepartment);

// Students
router.post("/students", createStudent);
router.delete("/students/:id", deleteStudent);

// Teachers
router.post("/faculty", createTeacher);
router.get("/teachers/pending", getPendingTeachers);
router.post("/teachers/:id/approve", approveTeacher);
router.post("/teachers/:id/reject", rejectTeacher);
router.delete("/teachers/:id", deleteTeacher);

// Admins
router.post("/admins", inviteAdmin);

// Courses
router.post("/courses", createCourse);

export default router;
