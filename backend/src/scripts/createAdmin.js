// Creates a college admin and prints a one-time link to set their password.
// Usage:
//   npm run create-admin -- --email head@college.edu --name "Dr. Rao" --college "TechVille Institute"
// The college is created if it doesn't exist yet. No email is sent.
import crypto from "crypto";
import { parseArgs, connect, disconnect } from "./_cli.js";
import User from "../models/user.model.js";
import College from "../models/college.model.js";
import { hashPassword } from "../services/password.service.js";
import { createOneTimeToken, INVITE_TTL } from "../services/oneTimeToken.service.js";

const { email: rawEmail, name, college: collegeName } = parseArgs();
const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

if (!email || typeof name !== "string" || typeof collegeName !== "string") {
  console.error('Usage: npm run create-admin -- --email <email> --name "<full name>" --college "<college name>"');
  process.exit(1);
}
if (!process.env.CLIENT_URL) {
  console.error("❌ CLIENT_URL is not set in backend/.env (needed for the set-password link)");
  process.exit(1);
}

try {
  await connect();

  if (await User.exists({ email })) {
    console.error(`❌ A user with email ${email} already exists.`);
    process.exit(1);
  }

  let college = await College.findOne({ name: collegeName });
  if (!college) {
    college = await College.create({ name: collegeName });
    console.log(`🏫 Created college "${collegeName}"`);
  }

  const { token, hash, expires } = createOneTimeToken(INVITE_TTL);
  const admin = await User.create({
    role: "Admin",
    fullName: name,
    email,
    password: await hashPassword(crypto.randomBytes(32).toString("hex")), // unusable until set
    isVerified: true,
    approvalStatus: "approved",
    college_id: college._id,
    resetTokenHash: hash,
    resetTokenExpires: expires,
    resetSentAt: new Date(),
  });
  await College.updateOne({ _id: college._id }, { $addToSet: { managers: admin._id } });

  console.log(`✅ Admin ${email} created for "${college.name}".`);
  console.log("\nSend them this one-time link to set their password (valid 24 hours):");
  console.log(`  ${process.env.CLIENT_URL}/reset-password/${token}\n`);
} catch (err) {
  console.error("❌ Failed:", err.message);
  process.exitCode = 1;
} finally {
  await disconnect();
}
