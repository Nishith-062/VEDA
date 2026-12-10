import { rateLimit } from "express-rate-limit";

// Limits are per client IP. Many students can share one college IP, so the login limit
// only counts *failed* attempts, and limits can be raised via env if a campus hits them.

const limiter = ({ windowMs, limit, skipSuccessfulRequests = false }) =>
  rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Too many requests. Please wait a few minutes and try again." },
  });

const FIFTEEN_MINUTES = 15 * 60 * 1000;

// Failed logins per IP
export const loginLimiter = limiter({
  windowMs: FIFTEEN_MINUTES,
  limit: Number(process.env.LOGIN_RATE_LIMIT) || 20,
  skipSuccessfulRequests: true,
});

// Endpoints that send email: signup, resend verification, forgot password
export const emailLimiter = limiter({
  windowMs: FIFTEEN_MINUTES,
  limit: Number(process.env.EMAIL_RATE_LIMIT) || 10,
});

// Token-guessing protection for reset links
export const resetLimiter = limiter({
  windowMs: FIFTEEN_MINUTES,
  limit: Number(process.env.RESET_RATE_LIMIT) || 20,
});
