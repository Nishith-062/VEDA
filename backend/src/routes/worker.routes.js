import express from "express";
import { claim, beat, complete, fail } from "../controllers/worker.controller.js";
import { requireWorker } from "../middleware/workerAuth.middleware.js";
import { workerResultUpload } from "../middleware/upload.middleware.js";

// Used only by the AI worker program (worker/), authenticated with WORKER_TOKEN.
const router = express.Router();

router.use(requireWorker);

router.post("/jobs/claim", claim);
router.post("/jobs/:id/heartbeat", beat);
router.post("/jobs/:id/complete", workerResultUpload, complete);
router.post("/jobs/:id/fail", fail);

export default router;
