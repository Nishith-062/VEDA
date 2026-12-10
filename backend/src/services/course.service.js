import mongoose from "mongoose";
import Course from "../models/course.model.js";

// Works out which of the logged-in teacher's courses a new lecture or class belongs to.
//   - course_id given  → must be one of the teacher's courses (else 403)
//   - no course_id     → allowed only when the teacher has exactly one course (old clients)
// Returns { course } or { error: { status, message } }.
export const resolveTeacherCourse = async (teacherId, courseId) => {
  if (courseId) {
    const course = mongoose.Types.ObjectId.isValid(courseId)
      ? await Course.findOne({ _id: courseId, faculty_id: teacherId }).select("_id course_name")
      : null;
    if (!course) return { error: { status: 403, message: "You don't teach this course." } };
    return { course };
  }

  const courses = await Course.find({ faculty_id: teacherId }).select("_id course_name").limit(2);
  if (courses.length === 0) {
    return {
      error: { status: 400, message: "No course is assigned to you yet. Ask your admin to create one." },
    };
  }
  if (courses.length > 1) return { error: { status: 400, message: "Choose a course." } };
  return { course: courses[0] };
};
