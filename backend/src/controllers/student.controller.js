import Course from "../models/course.model.js";
import Lecture from "../models/videoLecture.model.js";
import AudioLecture from "../models/audioLecture.model.js";
import User from "../models/user.model.js";
import { withAiStatus } from "../services/transcript.service.js";
import { PUBLISHED } from "../services/access.service.js";
import { withProgress, courseProgress, syncProgress, MAX_SYNC_ITEMS } from "../services/progress.service.js";
import { withQuiz } from "../services/quiz.service.js";
import { syncAttempts, MAX_SYNC_ATTEMPTS } from "../services/quizAttempt.service.js";

// ✅ Get all courses in student's department
export const getStudentCourses = async (req, res) => {
  try {
    const studentId = req.user._id; // from auth middleware
    const student = await User.findById(studentId);

    if (!student || student.role !== "Student") {
      return res.status(403).json({ message: "Unauthorized or not a student" });
    }

    // Find all courses in their department
    const courses = await Course.find({
      department_id: student.department_id,
    })
      .populate("faculty_id", "fullName email")
      .lean();

    // "4 of 10 lectures done" on each course card
    const progress = await courseProgress(studentId, courses.map((c) => c._id));

    res.status(200).json({
      message: "Courses fetched successfully",
      department: student.department_id,
      courses: courses.map((c) => ({ ...c, progress: progress[String(c._id)] })),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ✅ Get all lectures (videos) of a specific course (route checks course access)
export const getLecturesByCourse = async (req, res) => {
  try {
    const { courseId } = req.params;

    const lectures = await Lecture.find({ course_id: courseId })
      .populate("faculty_id", "fullName email")
      .select("title url duration course_name compressedSize createdAt")
      .lean();

    if (!lectures.length) {
      return res.status(404).json({ message: "No lectures found for this course" });
    }

    res.status(200).json({
      message: "Lectures fetched successfully",
      count: lectures.length,
      lectures: await withQuiz(req.user._id, "video", await withProgress(req.user._id, "video", await withAiStatus("video", lectures))),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAudioCourses = async (req, res) => {
  try {
        const { courseId } = req.params;
        

    // Lectures waiting for the teacher to review slide timings are not shown yet
    const lectures = await AudioLecture.find({ course_id: courseId, ...PUBLISHED })
      .populate("faculty_id", "fullName email")
      .select("title audio audioMime audioOriginal audioBytes slideBytes originalSize slides duration createdAt")
      .lean();

    if (!lectures.length) {
      return res.status(404).json({ message: "No lectures found for this course" });
    }

    res.status(200).json({
      message: "Lectures fetched successfully",
      count: lectures.length,
      lectures: await withQuiz(req.user._id, "audio", await withProgress(req.user._id, "audio", await withAiStatus("audio", lectures))),
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/students/sync { progress: [...], attempts: [...] } — what the student did offline:
// progress (C6), merged idempotently, and quiz attempts (A5), stored once and graded here.
export const sync = async (req, res) => {
  try {
    const items = req.body?.progress ?? [];
    const attempts = req.body?.attempts ?? [];
    if (!Array.isArray(items) || items.length > MAX_SYNC_ITEMS) {
      return res.status(400).json({ message: `Send at most ${MAX_SYNC_ITEMS} progress items at a time.` });
    }
    if (!Array.isArray(attempts) || attempts.length > MAX_SYNC_ATTEMPTS) {
      return res.status(400).json({ message: `Send at most ${MAX_SYNC_ATTEMPTS} quiz attempts at a time.` });
    }
    const { progress, rejected } = await syncProgress(req.user, items);
    res.status(200).json({ progress, rejected, attempts: await syncAttempts(req.user, attempts) });
  } catch (error) {
    console.error("Error in sync:", error);
    res.status(500).json({ message: error.message });
  }
};
