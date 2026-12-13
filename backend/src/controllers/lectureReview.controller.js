import mongoose from "mongoose";
import AudioLecture from "../models/audioLecture.model.js";
import AiJob from "../models/aiJob.model.js";
import LectureNotes from "../models/lectureNotes.model.js";
import Transcript from "../models/transcript.model.js";
import { enqueueQuietly } from "../services/aiJobs.service.js";
import { sendServerError } from "../services/serverError.service.js";

// A4 — the teacher checks the AI's slide timings, adjusts them and publishes.
// All three endpoints only work for the lecture's own teacher.

const findOwnLecture = (req) =>
  mongoose.Types.ObjectId.isValid(req.params.id)
    ? AudioLecture.findOne({ _id: req.params.id, faculty_id: req.user._id })
    : null;

// GET /api/lectures/audio/:id/review
export const getReview = async (req, res) => {
  try {
    const lecture = await findOwnLecture(req)?.lean();
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });
    const transcriptReady = !!(await Transcript.exists({ lectureType: "audio", lectureId: lecture._id }));
    res.status(200).json({
      lecture: {
        _id: lecture._id,
        title: lecture.title,
        course_name: lecture.course_name,
        status: lecture.status || "published",
        audio: lecture.audio,
        audioMime: lecture.audioMime,
        audioOriginal: lecture.audioOriginal,
        duration: lecture.duration,
        slides: lecture.slides,
        transcriptReady,
      },
    });
  } catch (err) {
    sendServerError(res, err);
  }
};

// PUT /api/lectures/audio/:id/timings { startTimes: [seconds per slide, in slide order] }
export const saveTimings = async (req, res) => {
  try {
    const lecture = await findOwnLecture(req);
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });

    const times = req.body?.startTimes;
    if (!Array.isArray(times) || times.length !== lecture.slides.length)
      return res.status(400).json({ message: `Give one start time per slide (${lecture.slides.length}).` });
    const nums = times.map(Number);
    if (nums.some((t) => !Number.isFinite(t) || t < 0))
      return res.status(400).json({ message: "Start times must be numbers of seconds, 0 or more." });
    if (nums.some((t, i) => i > 0 && t < nums[i - 1]))
      return res.status(400).json({ message: "Each slide must start at or after the previous one." });

    lecture.slides.forEach((slide, i) => (slide.startTime = nums[i]));
    await lecture.save();
    res.status(200).json({ message: "Timings saved", slides: lecture.slides });
  } catch (err) {
    sendServerError(res, err);
  }
};

// POST /api/lectures/audio/:id/publish — students can see it from now on.
export const publishLecture = async (req, res) => {
  try {
    const lecture = await findOwnLecture(req);
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });

    lecture.status = "published";
    await lecture.save();

    // Timings are final now: no automatic suggestion should override them
    await AiJob.deleteMany({ lectureId: lecture._id, type: "align_slides", status: "queued" });

    // Notes group the transcript by slide, so they are made once timings are final.
    // (If the transcript isn't ready yet, notes follow it automatically.)
    const [hasTranscript, hasNotes] = await Promise.all([
      Transcript.exists({ lectureType: "audio", lectureId: lecture._id }),
      LectureNotes.exists({ lectureType: "audio", lectureId: lecture._id }),
    ]);
    if (hasTranscript && !hasNotes) await enqueueQuietly("generate_notes", "audio", lecture._id);

    res.status(200).json({ message: "Lecture published" });
  } catch (err) {
    sendServerError(res, err);
  }
};
