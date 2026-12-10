import crypto from "crypto";
import User from "../models/user.model.js";
import Course from "../models/course.model.js";
import Department from "../models/department.model.js";
import { generateToken } from "../services/token.service.js";
import { hashPassword, verifyPassword } from "../services/password.service.js";
import { sendVerificationEmail } from "../services/email.service.js";

const VERIFICATION_TTL_MS = 15 * 60 * 1000;

export const signup = async (req, res) => {
  const {
    role,
    fullName,
    email,
    password,
    course_name,
    description,
    department_name,
    department_id,
    college_id,
  } = req.body;

  if (!role || !fullName || !email || !password)
    return res.status(400).json({ message: "All fields are required" });

  try {
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      if (!existingUser.isVerified) {
        return res.status(400).json({
          message:
            "Email already registered. Please verify your account via the link sent to your email.",
        });
      }
      return res.status(400).json({ message: "Email already exists" });
    }

    // Validate student department before creating anything or sending email
    let department = null;
    if (role === "Student") {
      if (!department_id || !department_name) {
        return res.status(400).json({
          message: "Department ID and department name are required for students.",
        });
      }
      department = await Department.findById(department_id);
      if (!department) return res.status(404).json({ message: "Department not found" });
    }

    const verificationToken = crypto.randomBytes(32).toString("hex");

    const newUser = new User({
      role,
      fullName,
      email,
      password: await hashPassword(password),
      isVerified: false,
      verificationToken,
      verificationTokenExpires: Date.now() + VERIFICATION_TTL_MS,
      college_id: college_id || null,
      department_id: department_id || null,
      department_name: department_name || null,
    });

    try {
      await sendVerificationEmail(email, verificationToken);
    } catch (err) {
      console.error("Failed to send verification email:", err);
      return res.status(500).json({
        message: "Failed to send verification email. Please try again later.",
      });
    }

    await newUser.save();

    if (role === "Teacher" && course_name) {
      await Course.create({
        course_name,
        description: description || "",
        faculty_id: newUser._id,
        department_id: department_id || null,
        college_id: college_id || null,
      });
    }

    if (department) {
      department.students.push(newUser._id);
      await department.save();
    }

    res.status(201).json({
      message: "Account created! Please verify your email — check your inbox or spam folder.",
    });
  } catch (error) {
    console.error("Error in signup:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const login = async (req, res) => {
  const { email, password } = req.body;

  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: "Invalid credentials" });

    const { ok, needsRehash } = await verifyPassword(password, user.password);
    if (!ok) return res.status(400).json({ message: "Invalid credentials" });

    // Upgrade accounts that still store a plain-text password
    if (needsRehash) {
      await User.updateOne({ _id: user._id }, { password: await hashPassword(password) });
    }

    if (!user.isVerified)
      return res.status(403).json({ message: "Please verify your email before logging in." });

    const token = generateToken(user._id, res);
    res.status(200).json({ user, token });
  } catch (error) {
    console.log("Error in login controller", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const logout = (req, res) => {
  try {
    res.cookie("jwt", "", {
      maxAge: 0,
      httpOnly: true,
      sameSite: "none",
      secure: true,
      path: "/",
    });
    res.status(200).json({ message: "Logged out Successfully" });
  } catch (error) {
    console.log("Error in logout controller", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const checkAuth = (req, res) => {
  try {
    res.status(200).json({ user: req.user, token: req.cookies.jwt });
  } catch (error) {
    console.log("Error in checkAuth controller", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const verifyEmail = async (req, res) => {
  try {
    const { token } = req.params;
    const user = await User.findOne({ verificationToken: token });

    if (user && user.isVerified) {
      return res.status(200).json({ message: "Your account is already verified" });
    }

    if (!user) {
      return res.status(400).json({ message: "Invalid or token verified" });
    }

    user.isVerified = true;
    user.verificationTokenExpires = undefined;
    await user.save();

    res.status(200).json({ message: "Email verified successfully!" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};
