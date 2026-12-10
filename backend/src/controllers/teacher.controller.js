import Course from "../models/course.model.js";

// GET /api/teacher/courses — the logged-in teacher's courses (for course pickers).
export const getMyCourses = async (req, res) => {
  try {
    const courses = await Course.find({ faculty_id: req.user._id })
      .select("course_name description department_id")
      .sort({ course_name: 1 })
      .lean();
    res.status(200).json({ courses });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
