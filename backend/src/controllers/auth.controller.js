import User from "../models/user.model.js";
import Course from "../models/course.model.js";
import Department from "../models/department.model.js";
import { generateToken } from "../services/token.service.js";
import { hashPassword, verifyPassword, validatePassword } from "../services/password.service.js";
import {
  createOneTimeToken,
  hashOneTimeToken,
  inCooldown,
  VERIFICATION_TTL,
  RESET_TTL,
} from "../services/oneTimeToken.service.js";
import { sendVerificationEmail, sendPasswordResetEmail } from "../services/email.service.js";

const SIGNUP_ROLES = ["Student", "Teacher"]; // Admins are created by script or invited by an admin

const SIGNUP_SUCCESS =
  "Account created! Please verify your email — check your inbox or spam folder.";
const RESEND_RESPONSE =
  "If an unverified account exists for this email, we've sent a new verification link.";
const FORGOT_RESPONSE =
  "If an account exists for this email, we've sent a link to reset the password.";

const normaliseEmail = (email) => (typeof email === "string" ? email.trim().toLowerCase() : "");

// Gives the user a fresh verification link and emails it. Throws if the email can't be sent.
const issueVerification = async (user) => {
  const { token, hash, expires } = createOneTimeToken(VERIFICATION_TTL);
  user.verificationTokenHash = hash;
  user.verificationToken = undefined;
  user.verificationTokenExpires = expires;
  user.verificationSentAt = new Date();
  await sendVerificationEmail(user.email, token);
};

// ---------- signup ----------

export const signup = async (req, res) => {
  const { role, fullName, password, course_name, description, department_id } = req.body;
  const email = normaliseEmail(req.body.email);

  if (!role || !fullName || !email || !password)
    return res.status(400).json({ message: "All fields are required" });

  if (!SIGNUP_ROLES.includes(role))
    return res.status(400).json({ message: "You can sign up as a Student or a Teacher." });

  const passwordError = validatePassword(password);
  if (passwordError) return res.status(400).json({ message: passwordError });

  try {
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      if (existingUser.isVerified) {
        return res.status(400).json({ message: "Email already exists" });
      }
      // Not verified yet: send a fresh link instead of failing (respecting the cooldown)
      if (!inCooldown(existingUser.verificationSentAt)) {
        await issueVerification(existingUser);
        await existingUser.save();
      }
      return res.status(201).json({ message: SIGNUP_SUCCESS });
    }

    // College and department come from the database, never from the client
    if (!department_id) return res.status(400).json({ message: "Please choose your department." });
    const department = await Department.findById(department_id).catch(() => null);
    if (!department) return res.status(404).json({ message: "Department not found" });

    if (role === "Teacher" && !course_name?.trim())
      return res.status(400).json({ message: "Please enter the course you teach." });

    const newUser = new User({
      role,
      fullName,
      email,
      password: await hashPassword(password),
      isVerified: false,
      approvalStatus: role === "Teacher" ? "pending" : "approved",
      college_id: department.college_id,
      department_id: department._id,
      department_name: department.name,
    });

    try {
      await issueVerification(newUser);
    } catch (err) {
      console.error("Failed to send verification email:", err);
      return res.status(500).json({
        message: "Failed to send verification email. Please try again later.",
      });
    }

    await newUser.save();

    if (role === "Teacher") {
      // Linked to the department when an admin approves the teacher
      await Course.create({
        course_name: course_name.trim(),
        description: description || "",
        faculty_id: newUser._id,
        department_id: department._id,
        college_id: department.college_id,
      });
    } else {
      await Department.updateOne({ _id: department._id }, { $addToSet: { students: newUser._id } });
    }

    res.status(201).json({ message: SIGNUP_SUCCESS, pendingApproval: role === "Teacher" });
  } catch (error) {
    console.error("Error in signup:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

// ---------- login / logout / session ----------

export const login = async (req, res) => {
  const { password } = req.body;
  const email = normaliseEmail(req.body.email);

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
      return res.status(403).json({
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email before logging in.",
      });

    if (user.approvalStatus === "pending")
      return res.status(403).json({
        code: "PENDING_APPROVAL",
        message: "Your account is waiting for approval from your college admin.",
      });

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

// ---------- email verification ----------

export const verifyEmail = async (req, res) => {
  try {
    const { token } = req.params;

    // Current links store a hash; links sent before hashing stored the raw token
    const user =
      (await User.findOne({ verificationTokenHash: hashOneTimeToken(token) })) ||
      (await User.findOne({ verificationToken: token }));

    if (!user) {
      return res.status(400).json({ code: "TOKEN_INVALID", message: "This verification link is not valid." });
    }

    if (user.isVerified) {
      return res.status(200).json({ message: "Your account is already verified" });
    }

    if (!user.verificationTokenExpires || user.verificationTokenExpires < new Date()) {
      return res.status(410).json({ code: "TOKEN_EXPIRED", message: "This verification link has expired." });
    }

    // The hash is kept so opening the link again shows "already verified"
    user.isVerified = true;
    user.verificationTokenExpires = undefined;
    await user.save();

    res.status(200).json({
      message: "Email verified successfully!",
      pendingApproval: user.approvalStatus === "pending",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};

export const resendVerification = async (req, res) => {
  const email = normaliseEmail(req.body.email);
  if (!email) return res.status(400).json({ message: "Email is required" });

  try {
    const user = await User.findOne({ email });
    if (user && !user.isVerified && !inCooldown(user.verificationSentAt)) {
      try {
        await issueVerification(user);
        await user.save();
      } catch (err) {
        console.error("Failed to resend verification email:", err);
      }
    }
    // Same answer whether or not the account exists
    res.status(200).json({ message: RESEND_RESPONSE });
  } catch (error) {
    console.error("Error in resendVerification:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// ---------- passwords ----------

export const forgotPassword = async (req, res) => {
  const email = normaliseEmail(req.body.email);
  if (!email) return res.status(400).json({ message: "Email is required" });

  try {
    const user = await User.findOne({ email });
    if (user && !inCooldown(user.resetSentAt)) {
      const { token, hash, expires } = createOneTimeToken(RESET_TTL);
      user.resetTokenHash = hash;
      user.resetTokenExpires = expires;
      user.resetSentAt = new Date();
      await user.save();
      try {
        await sendPasswordResetEmail(user.email, token);
      } catch (err) {
        console.error("Failed to send password reset email:", err);
      }
    }
    res.status(200).json({ message: FORGOT_RESPONSE });
  } catch (error) {
    console.error("Error in forgotPassword:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// Used by "forgot password" links and by admin invite / create-admin links.
export const resetPassword = async (req, res) => {
  const { token, password } = req.body;
  if (!token) return res.status(400).json({ code: "TOKEN_INVALID", message: "Reset link is not valid." });

  const passwordError = validatePassword(password);
  if (passwordError) return res.status(400).json({ message: passwordError });

  try {
    const user = await User.findOne({ resetTokenHash: hashOneTimeToken(token) });
    if (!user) {
      return res.status(400).json({ code: "TOKEN_INVALID", message: "This link is not valid or was already used." });
    }
    if (!user.resetTokenExpires || user.resetTokenExpires < new Date()) {
      return res.status(410).json({ code: "TOKEN_EXPIRED", message: "This link has expired. Please request a new one." });
    }

    user.password = await hashPassword(password);
    user.passwordChangedAt = new Date();
    user.resetTokenHash = undefined;
    user.resetTokenExpires = undefined;
    user.isVerified = true; // they proved they can read this inbox
    await user.save();

    res.status(200).json({ message: "Your password has been set. You can now log in." });
  } catch (error) {
    console.error("Error in resetPassword:", error);
    res.status(500).json({ message: "Server error" });
  }
};

export const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const passwordError = validatePassword(newPassword);
  if (passwordError) return res.status(400).json({ message: passwordError });
  if (currentPassword === newPassword)
    return res.status(400).json({ message: "The new password must be different." });

  try {
    const user = await User.findById(req.user._id);
    const { ok } = await verifyPassword(currentPassword, user.password);
    if (!ok) return res.status(400).json({ message: "Current password is incorrect." });

    user.password = await hashPassword(newPassword);
    user.passwordChangedAt = new Date();
    await user.save();

    // Other sessions are now invalid; give this one a fresh token
    const token = generateToken(user._id, res);
    res.status(200).json({ message: "Password changed.", token });
  } catch (error) {
    console.error("Error in changePassword:", error);
    res.status(500).json({ message: "Server error" });
  }
};
