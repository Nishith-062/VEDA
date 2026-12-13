import mongoose from "mongoose";
import Course from "../models/course.model.js";
import { lectureModel } from "./aiJobs.service.js";
import { sendServerError } from "./serverError.service.js";

// S1 — who may read a course's content (docs/design-learning-loop.md).
//   Student → the course is in their department
//   Teacher → they teach the course
//   Admin   → the course is in their college

export const LECTURE_TYPES = ["audio", "video"];

const same = (a, b) => a != null && b != null && String(a) === String(b);
const validId = (id) => mongoose.Types.ObjectId.isValid(id);

export const canViewCourse = (user, course) => {
  if (!user || !course) return false;
  switch (user.role) {
    case "Student":
      return same(course.department_id, user.department_id);
    case "Teacher":
      return same(course.faculty_id, user._id);
    case "Admin":
      return same(course.college_id, user.college_id);
    default:
      return false;
  }
};

const COURSE_FIELDS = "faculty_id college_id department_id course_name";

export const findCourse = (courseId) =>
  validId(courseId) ? Course.findById(courseId).select(COURSE_FIELDS).lean() : null;

// Audio lectures waiting for slide-timing review have a status; older ones have none (= published).
export const PUBLISHED = { status: { $nin: ["processing", "review"] } };
export const isPublished = (lecture) => !["processing", "review"].includes(lecture?.status);

// Loads a lecture the user may read.
// Returns { lecture, course } or { error: { status, message } }.
//   404 — no such lecture, or an unpublished lecture of another teacher
//   403 — the lecture exists but belongs to a course the user can't view
export const findViewableLecture = async (user, lectureType, lectureId, select) => {
  const notFound = { error: { status: 404, message: "Lecture not found" } };
  if (!LECTURE_TYPES.includes(lectureType) || !validId(lectureId)) return notFound;

  const query = lectureModel(lectureType).findById(lectureId);
  if (select) query.select(`${select} course_id faculty_id status`);
  const lecture = await query.lean();
  if (!lecture) return notFound;

  const isOwner = same(lecture.faculty_id, user?._id);
  if (!isPublished(lecture) && !isOwner) return notFound;

  const course = await findCourse(lecture.course_id);
  if (!isOwner && !canViewCourse(user, course)) {
    return { error: { status: 403, message: "You don't have access to this lecture." } };
  }
  return { lecture, course };
};

// Route guard for /:courseId routes. Sets req.course.
export const requireCourseAccess = async (req, res, next) => {
  try {
    const course = await findCourse(req.params.courseId);
    if (!course) return res.status(404).json({ message: "Course not found" });
    if (!canViewCourse(req.user, course)) {
      return res.status(403).json({ message: "You don't have access to this course." });
    }
    req.course = course;
    next();
  } catch (err) {
    sendServerError(res, err);
  }
};

// Route guard for /:lectureType/:id routes (or /audio/:id with lectureType fixed).
// Sets req.lecture and req.course.
export const requireLectureAccess = (lectureType) => async (req, res, next) => {
  try {
    const type = lectureType || req.params.lectureType;
    const { lecture, course, error } = await findViewableLecture(req.user, type, req.params.id);
    if (error) return res.status(error.status).json({ message: error.message });
    req.lecture = lecture;
    req.course = course;
    next();
  } catch (err) {
    sendServerError(res, err);
  }
};
