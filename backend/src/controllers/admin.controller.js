import crypto from "crypto";
import mongoose from "mongoose";
import User from "../models/user.model.js";
import Department from "../models/department.model.js";
import Course from "../models/course.model.js";
import College from "../models/college.model.js";
import LectureProgress from "../models/lectureProgress.model.js";
import QuizAttempt from "../models/quizAttempt.model.js";
import { hashPassword, validatePassword } from "../services/password.service.js";
import { createOneTimeToken, INVITE_TTL } from "../services/oneTimeToken.service.js";
import { sendInviteEmail } from "../services/email.service.js";

// Every admin action is limited to the admin's own college. Anything outside it
// answers 404, so admins can't even learn that it exists.

const isId = (id) => mongoose.Types.ObjectId.isValid(id);
const normaliseEmail = (email) => (typeof email === "string" ? email.trim().toLowerCase() : "");

const findDepartmentInCollege = (id, collegeId) =>
  isId(id) ? Department.findOne({ _id: id, college_id: collegeId }) : null;

const findUserInCollege = (id, role, collegeId) =>
  isId(id) ? User.findOne({ _id: id, role, college_id: collegeId }) : null;

const emailTaken = async (email) => !!(await User.exists({ email }));

// ----------------------------
// Departments

export const getDepartments = async (req, res) => {
  try {
    const departments = await Department.aggregate([
      { $match: { college_id: req.user.college_id } },
      { $lookup: { from: "users", localField: "students", foreignField: "_id", as: "studentsList" } },
      { $lookup: { from: "users", localField: "faculty", foreignField: "_id", as: "facultyList" } },
      { $lookup: { from: "courses", localField: "_id", foreignField: "department_id", as: "coursesList" } },
      {
        $project: {
          _id: 1,
          name: 1,
          description: 1,
          totalStudents: { $size: "$studentsList" },
          totalFaculty: { $size: "$facultyList" },
          totalCourses: { $size: "$coursesList" },
        },
      },
    ]);

    res.status(200).json({ success: true, departments });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getDepartmentDetails = async (req, res) => {
  try {
    const query = findDepartmentInCollege(req.params.id, req.user.college_id);
    const department =
      query &&
      (await query
        .populate({ path: "faculty", select: "fullName email role" })
        .populate({ path: "students", select: "fullName email role" })
        .populate({ path: "courses", select: "course_name description" }));

    if (!department) return res.status(404).json({ message: "Department not found" });

    res.status(200).json(department);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const createDepartment = async (req, res) => {
  try {
    const { name, description } = req.body;
    if (!name?.trim()) return res.status(400).json({ message: "Department name is required" });

    const exists = await Department.findOne({ name, college_id: req.user.college_id });
    if (exists) return res.status(400).json({ message: "Department already exists" });

    const department = await Department.create({
      name,
      description,
      college_id: req.user.college_id,
    });

    await College.findByIdAndUpdate(req.user.college_id, {
      $push: { departments: department._id },
    });

    res.status(201).json({ message: "Department created", department });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ----------------------------
// Students and teachers

const createMember = (role, listField) => async (req, res) => {
  try {
    const { fullName, password, department_id } = req.body;
    const email = normaliseEmail(req.body.email);

    if (!fullName || !email) return res.status(400).json({ message: "Name and email are required" });
    const passwordError = validatePassword(password);
    if (passwordError) return res.status(400).json({ message: passwordError });

    const department = await findDepartmentInCollege(department_id, req.user.college_id);
    if (!department) return res.status(404).json({ message: "Department not found" });

    if (await emailTaken(email)) return res.status(400).json({ message: "Email already exists" });

    // Admin-created accounts are trusted: verified and approved, no email sent
    const member = await User.create({
      fullName,
      email,
      password: await hashPassword(password),
      isVerified: true,
      approvalStatus: "approved",
      role,
      department_id: department._id,
      department_name: department.name,
      college_id: req.user.college_id,
    });

    await Department.updateOne({ _id: department._id }, { $addToSet: { [listField]: member._id } });

    res.status(201).json({ message: `${role} created`, [role.toLowerCase()]: member });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const createStudent = createMember("Student", "students");
export const createTeacher = createMember("Teacher", "faculty");

const deleteMember = (role, listField) => async (req, res) => {
  try {
    const member = await findUserInCollege(req.params.id, role, req.user.college_id);
    if (!member) return res.status(404).json({ message: `${role} not found` });

    await Department.updateOne({ _id: member.department_id }, { $pull: { [listField]: member._id } });
    await User.deleteOne({ _id: member._id });
    await LectureProgress.deleteMany({ userId: member._id }); // their learning data goes with them
    await QuizAttempt.deleteMany({ userId: member._id });

    res.status(200).json({ message: `${role} removed` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message });
  }
};

export const deleteStudent = deleteMember("Student", "students");
export const deleteTeacher = deleteMember("Teacher", "faculty");

// ----------------------------
// Courses

export const createCourse = async (req, res) => {
  try {
    const { course_name, description, department_id, faculty_id } = req.body;

    const department = await findDepartmentInCollege(department_id, req.user.college_id);
    if (!department) return res.status(404).json({ message: "Department not found" });

    const faculty = await findUserInCollege(faculty_id, "Teacher", req.user.college_id);
    if (!faculty) return res.status(400).json({ message: "Invalid faculty" });

    const course = await Course.create({
      course_name,
      description,
      department_id,
      college_id: req.user.college_id,
      faculty_id,
    });

    await Department.updateOne({ _id: department_id }, { $addToSet: { courses: course._id } });

    res.status(201).json({ message: "Course created", course });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ----------------------------
// Teacher sign-up approvals

export const getPendingTeachers = async (req, res) => {
  try {
    const teachers = await User.find({
      role: "Teacher",
      approvalStatus: "pending",
      college_id: req.user.college_id,
    })
      .select("fullName email department_id department_name isVerified createdAt")
      .sort({ createdAt: 1 })
      .lean();

    // Attach the course each teacher asked for at signup
    const courses = await Course.find({ faculty_id: { $in: teachers.map((t) => t._id) } })
      .select("faculty_id course_name")
      .lean();
    const courseByTeacher = new Map(courses.map((c) => [String(c.faculty_id), c.course_name]));

    res.status(200).json({
      teachers: teachers.map((t) => ({ ...t, course_name: courseByTeacher.get(String(t._id)) || null })),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const approveTeacher = async (req, res) => {
  try {
    const teacher = await findUserInCollege(req.params.id, "Teacher", req.user.college_id);
    if (!teacher || teacher.approvalStatus !== "pending")
      return res.status(404).json({ message: "Pending teacher not found" });

    teacher.approvalStatus = "approved";
    await teacher.save();

    const courseIds = (await Course.find({ faculty_id: teacher._id }).select("_id")).map((c) => c._id);
    await Department.updateOne(
      { _id: teacher.department_id },
      { $addToSet: { faculty: teacher._id, courses: { $each: courseIds } } }
    );

    res.status(200).json({ message: "Teacher approved" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Rejecting removes the request completely, so the person can sign up again if it was a mistake.
export const rejectTeacher = async (req, res) => {
  try {
    const teacher = await findUserInCollege(req.params.id, "Teacher", req.user.college_id);
    if (!teacher || teacher.approvalStatus !== "pending")
      return res.status(404).json({ message: "Pending teacher not found" });

    await Course.deleteMany({ faculty_id: teacher._id });
    await User.deleteOne({ _id: teacher._id });

    res.status(200).json({ message: "Teacher request rejected" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ----------------------------
// Admin invites

export const inviteAdmin = async (req, res) => {
  const { fullName } = req.body;
  const email = normaliseEmail(req.body.email);
  if (!fullName?.trim() || !email) return res.status(400).json({ message: "Name and email are required" });

  try {
    if (await emailTaken(email)) return res.status(400).json({ message: "Email already exists" });

    const college = await College.findById(req.user.college_id).select("name");
    const { token, hash, expires } = createOneTimeToken(INVITE_TTL);

    // Unusable random password until they open the link and set their own
    const admin = await User.create({
      role: "Admin",
      fullName: fullName.trim(),
      email,
      password: await hashPassword(crypto.randomBytes(32).toString("hex")),
      isVerified: true,
      approvalStatus: "approved",
      college_id: req.user.college_id,
      resetTokenHash: hash,
      resetTokenExpires: expires,
      resetSentAt: new Date(),
    });

    try {
      await sendInviteEmail(email, token, {
        fullName: admin.fullName,
        invitedBy: req.user.fullName,
        collegeName: college?.name || "your college",
      });
    } catch (err) {
      console.error("Failed to send invite email:", err);
      await User.deleteOne({ _id: admin._id });
      return res.status(502).json({ message: "Could not send the invite email. Please try again." });
    }

    await College.updateOne({ _id: req.user.college_id }, { $addToSet: { managers: admin._id } });

    res.status(201).json({ message: `Invite sent to ${email}` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
