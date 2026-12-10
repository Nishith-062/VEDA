import express from "express";
import { subscribe, notifyAll } from "../controllers/notification.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/subscribe", subscribe);
router.post("/notify", protectRoute, notifyAll);

export default router;
