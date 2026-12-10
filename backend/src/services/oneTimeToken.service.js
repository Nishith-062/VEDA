import crypto from "crypto";

// Random single-use tokens for email links (verification, password reset, invites).
// The raw token goes in the email; only its SHA-256 hash is stored, so a leaked
// database can't be used to verify accounts or reset passwords.

export const hashOneTimeToken = (token) =>
  crypto.createHash("sha256").update(String(token)).digest("hex");

export const createOneTimeToken = (ttlMs) => {
  const token = crypto.randomBytes(32).toString("hex");
  return {
    token,
    hash: hashOneTimeToken(token),
    expires: new Date(Date.now() + ttlMs),
  };
};

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;

export const VERIFICATION_TTL = 24 * HOUR;
export const RESET_TTL = 30 * MINUTE;
export const INVITE_TTL = 24 * HOUR;
export const EMAIL_COOLDOWN = 1 * MINUTE; // minimum gap between emails to one user

// True if `sentAt` is recent enough that we shouldn't send another email yet.
export const inCooldown = (sentAt) =>
  !!sentAt && Date.now() - new Date(sentAt).getTime() < EMAIL_COOLDOWN;
