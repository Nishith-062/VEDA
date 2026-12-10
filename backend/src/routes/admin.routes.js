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
router.delete("/teachers/:id", deleteTeacher);

// Courses
router.post("/courses", createCourse);

export default router;
