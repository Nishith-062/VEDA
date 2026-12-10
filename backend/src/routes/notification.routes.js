import express from "express";
import { subscribe, notifyAll } from "../controllers/notification.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";

const router = express.Router();

router.post("/subscribe", protectRoute, subscribe);
router.post("/notify", protectRoute, requireRole("Teacher"), notifyAll);

export default router;
