// Wipes ALL VEDA collections and inserts demo data.
// Usage: npm run seed -- --yes   (uses MONGODB_URL from backend/.env)
import mongoose from "mongoose";
import "../config/env.js";
import { hashPassword } from "../services/password.service.js";
import User from "../models/user.model.js";
import College from "../models/college.model.js";
import Department from "../models/department.model.js";
import Course from "../models/course.model.js";
import Lecture from "../models/videoLecture.model.js";
import SlideAudioLecture from "../models/audioLecture.model.js";
import LiveClass from "../models/liveClass.model.js";
import Notifications from "../models/pushSubscription.model.js";

if (!process.env.MONGODB_URL) {
  console.error("❌ MONGODB_URL is not set in backend/.env");
  process.exit(1);
}

if (!process.argv.includes("--yes")) {
  const host = process.env.MONGODB_URL.replace(/\/\/[^@]*@/, "//"); // hide credentials
  console.error(`⚠️  This DELETES all data in ${host} and replaces it with demo data.`);
  console.error("   Re-run with --yes to continue:  npm run seed -- --yes");
  process.exit(1);
}

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URL);
    console.log("✅ MongoDB Connected Successfully");
  } catch (error) {
    console.error("❌ MongoDB connection error:", error.message);
    process.exit(1);
  }
};

// --- Seed Function ---
const seedData = async () => {
  try {
    console.log("🌱 Clearing old data...");
    await Promise.all([
      User.deleteMany({}),
      College.deleteMany({}),
      Department.deleteMany({}),
      Course.deleteMany({}),
      Lecture.deleteMany({}),
      SlideAudioLecture.deleteMany({}),
      LiveClass.deleteMany({}),
      Notifications.deleteMany({}),
    ]);

    console.log("🧑‍🎓 Inserting seed data...");

    // ----- COLLEGE -----
    const college = await College.create({
      name: "TechVille Institute of Technology",
      description: "A top engineering college focusing on AI and Web3 innovation.",
      address: "Hyderabad, India",
    });

    // ----- USERS -----
    const admin = await User.create({
      role: "Admin",
      email: "admin@techville.edu",
      fullName: "Dr. Ramesh Kumar",
      password: await hashPassword("admin123"),
      isVerified: true,
      college_id: college._id,
    });

    const teacher1 = await User.create({
      role: "Teacher",
      email: "jane@techville.edu",
      fullName: "Jane Doe",
      password: await hashPassword("teacher123"),
      isVerified: true,
      college_id: college._id,
    });

    const teacher2 = await User.create({
      role: "Teacher",
      email: "rahul@techville.edu",
      fullName: "Rahul Sharma",
      password: await hashPassword("teacher123"),
      isVerified: true,
      college_id: college._id,
    });

    const student1 = await User.create({
      role: "Student",
      email: "student1@techville.edu",
      fullName: "Arjun Patel",
      password: await hashPassword("student123"),
      isVerified: true,
      college_id: college._id,
    });

    const student2 = await User.create({
      role: "Student",
      email: "student2@techville.edu",
      fullName: "Priya Mehta",
      password: await hashPassword("student123"),
      isVerified: true,
      college_id: college._id,
    });

    // ----- GUEST ACCOUNTS -----
    // The login page's "guest" buttons sign in with these. Keep them in step with
    // loginAsGuest in frontend/src/pages/auth/LoginPage.jsx.
    const guestUser = async (role, email, fullName, password) =>
      User.create({ role, email, fullName, password: await hashPassword(password), isVerified: true, college_id: college._id });
    const guestAdmin = await guestUser("Admin", "veda@gmail.com", "Guest Admin", "admin@123");
    const guestTeacher = await guestUser("Teacher", "ukchoudhury@gmail.com", "Guest Teacher", "123456");
    const guestStudent = await guestUser("Student", "stu@gmail.com", "Guest Student", "123456");

    // ----- DEPARTMENT -----
    const csDept = await Department.create({
      name: "Computer Science and Engineering",
      description: "Focuses on AI, ML, and Full Stack Development.",
      college_id: college._id,
      faculty: [teacher1._id, teacher2._id, guestTeacher._id],
      students: [student1._id, student2._id, guestStudent._id],
    });

    // Update users with department_id
    await Promise.all([
      User.updateMany({ _id: { $in: [teacher1._id, teacher2._id, guestTeacher._id] } }, { department_id: csDept._id, department_name: csDept.name }),
      User.updateMany({ _id: { $in: [student1._id, student2._id, guestStudent._id] } }, { department_id: csDept._id, department_name: csDept.name }),
    ]);

    // ----- COURSES -----
    const course1 = await Course.create({
      faculty_id: teacher1._id,
      college_id: college._id,
      department_id: csDept._id,
      course_name: "Introduction to Machine Learning",
      description: "Covers fundamentals of supervised and unsupervised learning.",
    });

    const course2 = await Course.create({
      faculty_id: teacher2._id,
      college_id: college._id,
      department_id: csDept._id,
      course_name: "Web Development with MERN",
      description: "Learn how to build modern web apps using MongoDB, Express, React, and Node.",
    });

    // Gives the guest teacher a course of their own to manage
    const guestCourse = await Course.create({
      faculty_id: guestTeacher._id,
      college_id: college._id,
      department_id: csDept._id,
      course_name: "Data Structures and Algorithms",
      description: "Arrays, linked lists, trees, graphs and the algorithms that use them.",
    });

    // The department lists its courses (the admin's department page counts this list)
    csDept.courses = [course1._id, course2._id, guestCourse._id];
    await csDept.save();

    // ----- LECTURES -----
    const lecture1 = await Lecture.create({
      title: "Linear Regression Basics",
      faculty_id: teacher1._id,
      url: "https://example.com/ml/linear-regression.mp4",
      originalSize: 120,
      compressedSize: 80,
      course_id: course1._id,
      course_name: course1.course_name,
      duration: 45,
    });

    const lecture2 = await Lecture.create({
      title: "React Fundamentals",
      faculty_id: teacher2._id,
      url: "https://example.com/webdev/react-basics.mp4",
      originalSize: 150,
      compressedSize: 90,
      course_id: course2._id,
      course_name: course2.course_name,
      duration: 60,
    });

    // ----- SLIDE + AUDIO LECTURES -----
    const slideAudioLecture = await SlideAudioLecture.create({
      title: "Deep Learning Overview",
      faculty_id: teacher1._id,
      course_id: course1._id,
      course_name: course1.course_name,
      originalSize: 200,
      duration: 50,
      audio: "https://example.com/audio/deep-learning.mp3",
      slides: [
        { slideNumber: 1, slideUrl: "https://example.com/slides/slide1.png", startTime: 0 },
        { slideNumber: 2, slideUrl: "https://example.com/slides/slide2.png", startTime: 30 },
      ],
    });

    // ----- LIVE CLASSES -----
    const liveClass = await LiveClass.create({
      faculty_id: teacher2._id,
      course_id: course2._id,
      title: "Live React State Management Session",
      description: "Interactive class on React state and context API.",
      startTime: new Date(Date.now() + 3600000),
      endTime: new Date(Date.now() + 7200000),
      streamId: "stream123",
      status: "scheduled",
    });

    // ----- NOTIFICATIONS -----
    await Notifications.create([
      {
        userId: student1._id,
        role: "Student",
        endpoint: "endpoint1",
        keys: { p256dh: "key1", auth: "auth1" },
      },
      {
        userId: teacher1._id,
        role: "Teacher",
        endpoint: "endpoint2",
        keys: { p256dh: "key2", auth: "auth2" },
      },
    ]);

    // ----- UPDATE COLLEGE -----
    college.managers = [admin._id, guestAdmin._id];
    college.teachers = [teacher1._id, teacher2._id, guestTeacher._id];
    college.departments = [csDept._id];
    await college.save();

    console.log("✅ Seeding completed successfully!");
    process.exit();
  } catch (error) {
    console.error("❌ Error while seeding:", error);
    process.exit(1);
  }
};

// --- Run ---
await connectDB();
await seedData();
