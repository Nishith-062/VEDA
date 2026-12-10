import express from "express";
import authRoutes from "./auth.routes.js";
import adminRoutes from "./admin.routes.js";
import studentRoutes from "./student.routes.js";
import lectureRoutes from "./lecture.routes.js";
import liveClassRoutes from "./liveClass.routes.js";
import audioLiveClassRoutes from "./audioLiveClass.routes.js";
import notificationRoutes from "./notification.routes.js";
import publicRoutes from "./public.routes.js";
import teacherRoutes from "./teacher.routes.js";
import workerRoutes from "./worker.routes.js";

// Everything here is mounted under /api (see app.js).
const router = express.Router();

router.use("/user", authRoutes);
router.use("/admin", adminRoutes);
router.use("/students", studentRoutes);
router.use("/lectures", lectureRoutes);
router.use("/live-class", liveClassRoutes);
router.use("/Audioclass-live", audioLiveClassRoutes);
router.use("/notifications", notificationRoutes);
router.use("/public", publicRoutes);
router.use("/teacher", teacherRoutes);
router.use("/worker", workerRoutes);

export default router;
