import express from "express";
import {
  login,
  logout,
  signup,
  checkAuth,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  changePassword,
} from "../controllers/auth.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { loginLimiter, emailLimiter, resetLimiter } from "../middleware/rateLimit.middleware.js";

const router = express.Router();

router.post("/signup", emailLimiter, signup);
router.post("/login", loginLimiter, login);
router.post("/logout", logout);
router.get("/check", protectRoute, checkAuth);

// Email verification
router.get("/verify/:token", verifyEmail);
router.post("/resend-verification", emailLimiter, resendVerification);

// Passwords
router.post("/forgot-password", emailLimiter, forgotPassword);
router.post("/reset-password", resetLimiter, resetPassword);
router.post("/change-password", protectRoute, changePassword);

export default router;
