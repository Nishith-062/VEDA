import mongoose from "mongoose";
import Transcript from "../models/transcript.model.js";
import AudioLecture from "../models/audioLecture.model.js";
import Lecture from "../models/videoLecture.model.js";
import { toVtt, withAiStatus } from "../services/transcript.service.js";
import { withQuizStatus } from "../services/quiz.service.js";
import { lectureModel, retryLectureJobs } from "../services/aiJobs.service.js";
import { sendServerError } from "../services/serverError.service.js";

const LECTURE_TYPES = ["audio", "video"];
const validLecture = (req) =>
  LECTURE_TYPES.includes(req.params.lectureType) && mongoose.Types.ObjectId.isValid(req.params.id);

// GET /api/lectures/:lectureType/:id/transcript[?v=<version>][&format=vtt]
// Generated text never changes for a given version, so a versioned URL is cached for a year.
export const getTranscript = async (req, res) => {
  if (!validLecture(req)) return res.status(404).json({ message: "Transcript not found" });
  try {
    const transcript = await Transcript.findOne({
      lectureType: req.params.lectureType,
      lectureId: req.params.id,
    }).lean();
    if (!transcript) return res.status(404).json({ message: "Transcript not found" });

    const versioned = Number(req.query.v) === transcript.version;
    res.set("Cache-Control", versioned ? "private, max-age=31536000, immutable" : "no-cache");

    if (req.query.format === "vtt") {
      return res.type("text/vtt").send(toVtt(transcript.segments));
    }
    res.status(200).json({
      lectureType: transcript.lectureType,
      lectureId: transcript.lectureId,
      language: transcript.language,
      version: transcript.version,
      segments: transcript.segments,
    });
  } catch (err) {
    sendServerError(res, err);
  }
};

// POST /api/lectures/:lectureType/:id/ai/retry — owning teacher re-queues failed AI work.
export const retryAi = async (req, res) => {
  if (!validLecture(req)) return res.status(404).json({ message: "Lecture not found" });
  try {
    const lecture = await lectureModel(req.params.lectureType)
      .findOne({ _id: req.params.id, faculty_id: req.user._id })
      .select("_id");
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });

    await retryLectureJobs(req.params.lectureType, lecture._id);
    res.status(200).json({ message: "Queued again" });
  } catch (err) {
    sendServerError(res, err);
  }
};

// GET /api/teacher/lectures — the teacher's recent lectures with transcript status.
export const getTeacherLectures = async (req, res) => {
  try {
    const [audio, video] = await Promise.all([
      AudioLecture.find({ faculty_id: req.user._id })
        .select("title course_name status createdAt")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      Lecture.find({ faculty_id: req.user._id })
        .select("title course_name createdAt")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    ]);
    const lectures = [
      ...(await withQuizStatus("audio", await withAiStatus("audio", audio))).map((l) => ({ ...l, lectureType: "audio" })),
      ...(await withQuizStatus("video", await withAiStatus("video", video))).map((l) => ({ ...l, lectureType: "video" })),
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.status(200).json({ lectures });
  } catch (err) {
    sendServerError(res, err);
  }
};
