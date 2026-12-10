import fs from "fs";
import mongoose from "mongoose";
import {
  JOB_TYPES,
  JobError,
  claimJob,
  heartbeat,
  completeJob,
  failJob,
} from "../services/aiJobs.service.js";
import { removeFiles } from "../services/media.service.js";

const isWorkerId = (id) => typeof id === "string" && id.length > 0 && id.length <= 100;
const isJobId = (id) => mongoose.Types.ObjectId.isValid(id);

const sendError = (res, err) => {
  if (err instanceof JobError) return res.status(err.status).json({ message: err.message });
  console.error("Worker API error:", err);
  res.status(500).json({ message: err.message });
};

// POST /api/worker/jobs/claim { workerId, types } → 200 { job, inputs } | 204
export const claim = async (req, res) => {
  const { workerId, types } = req.body || {};
  if (!isWorkerId(workerId)) return res.status(400).json({ message: "workerId is required" });
  const wanted = Array.isArray(types) ? types.filter((t) => JOB_TYPES.includes(t)) : [];
  if (!wanted.length) return res.status(400).json({ message: `types must include one of: ${JOB_TYPES.join(", ")}` });

  try {
    const claimed = await claimJob(workerId, wanted);
    if (!claimed) return res.status(204).end();
    const { job, inputs } = claimed;
    res.status(200).json({
      job: {
        id: job._id,
        type: job.type,
        lectureType: job.lectureType,
        lectureId: job.lectureId,
        attempts: job.attempts,
        leaseMs: job.lockedUntil.getTime() - Date.now(),
      },
      inputs,
    });
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/worker/jobs/:id/heartbeat { workerId }
export const beat = async (req, res) => {
  if (!isJobId(req.params.id) || !isWorkerId(req.body?.workerId)) return res.status(400).json({ message: "Bad request" });
  try {
    await heartbeat(req.params.id, req.body.workerId);
    res.status(200).json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/worker/jobs/:id/complete (multipart: workerId, result=<JSON file>, file=<optional media>)
export const complete = async (req, res) => {
  const resultFile = req.files?.result?.[0];
  const mediaFile = req.files?.file?.[0];
  try {
    if (!isJobId(req.params.id) || !isWorkerId(req.body?.workerId)) {
      removeFiles(mediaFile?.path);
      return res.status(400).json({ message: "Bad request" });
    }

    let result = {};
    if (resultFile) {
      try {
        result = JSON.parse(fs.readFileSync(resultFile.path, "utf8"));
      } catch {
        removeFiles(mediaFile?.path);
        return res.status(400).json({ message: "result must be a JSON file" });
      }
    }

    await completeJob(req.params.id, req.body.workerId, result, mediaFile);
    res.status(200).json({ ok: true });
  } catch (err) {
    sendError(res, err);
  } finally {
    removeFiles(resultFile?.path, mediaFile?.path);
  }
};

// POST /api/worker/jobs/:id/fail { workerId, error, retryable }
export const fail = async (req, res) => {
  if (!isJobId(req.params.id) || !isWorkerId(req.body?.workerId)) return res.status(400).json({ message: "Bad request" });
  try {
    const job = await failJob(req.params.id, req.body.workerId, req.body.error, req.body.retryable !== false);
    res.status(200).json({ status: job.status });
  } catch (err) {
    sendError(res, err);
  }
};
