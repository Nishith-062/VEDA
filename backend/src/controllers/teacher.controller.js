import mongoose from "mongoose";
import Course from "../models/course.model.js";
import { findCourse, LECTURE_TYPES } from "../services/access.service.js";
import { lectureModel } from "../services/aiJobs.service.js";
import { cached, courseInsights, lectureInsights } from "../services/insights.service.js";
import { sendServerError } from "../services/serverError.service.js";

// GET /api/teacher/courses — the logged-in teacher's courses (for course pickers).
export const getMyCourses = async (req, res) => {
  try {
    const courses = await Course.find({ faculty_id: req.user._id })
      .select("course_name description department_id")
      .sort({ course_name: 1 })
      .lean();
    res.status(200).json({ courses });
  } catch (err) {
    sendServerError(res, err);
  }
};

// ---------- A8 — insights (owning teacher only) ----------

const same = (a, b) => a != null && b != null && String(a) === String(b);

// GET /api/teacher/courses/:courseId/insights
export const getCourseInsights = async (req, res) => {
  try {
    const course = await findCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: "Course not found" });
    if (!same(course.faculty_id, req.user._id)) return res.status(403).json({ message: "You don't teach this course." });

    const data = await cached(`course:${course._id}`, () => courseInsights(course));
    res.set("Cache-Control", "private, no-cache");
    res.status(200).json({ course: { _id: course._id, course_name: course.course_name }, ...data });
  } catch (err) {
    sendServerError(res, err);
  }
};

// GET /api/teacher/lectures/:lectureType/:id/insights
export const getLectureInsights = async (req, res) => {
  try {
    const { lectureType, id } = req.params;
    if (!LECTURE_TYPES.includes(lectureType) || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Lecture not found" });
    }
    const lecture = await lectureModel(lectureType).findById(id).select("title duration slides course_id faculty_id").lean();
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });
    const course = await findCourse(lecture.course_id);
    if (!course || !(same(course.faculty_id, req.user._id) || same(lecture.faculty_id, req.user._id))) {
      return res.status(403).json({ message: "You don't teach this course." });
    }

    const data = await cached(`lecture:${lectureType}:${id}`, () => lectureInsights(lectureType, lecture, course));
    res.set("Cache-Control", "private, no-cache");
    res.status(200).json(data);
  } catch (err) {
    sendServerError(res, err);
  }
};
