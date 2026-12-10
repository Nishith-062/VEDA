import sgMail from "@sendgrid/mail";
import "../config/env.js";

// Provider-neutral email sending.
//   EMAIL_PROVIDER=sendgrid (default) → SENDGRID_API_KEY
//   EMAIL_PROVIDER=smtp               → SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS
//   EMAIL_PROVIDER=console            → nothing is sent; the email and its links are printed
//                                       (local development and tests)
// Any free SMTP account (e.g. a Gmail app password) works with the smtp provider.

const PROVIDER = (process.env.EMAIL_PROVIDER || "sendgrid").toLowerCase();
const FROM = process.env.EMAIL_FROM || "nishith.cbit@gmail.com"; // must be a verified sender
const CLIENT_URL = process.env.CLIENT_URL;

let smtpTransport = null;

const sendWithSmtp = async (msg) => {
  if (!smtpTransport) {
    const { default: nodemailer } = await import("nodemailer");
    smtpTransport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  await smtpTransport.sendMail(msg);
};

// Emails "sent" with the console provider (most recent last). Used by tests.
export const outbox = [];

const sendToConsole = (msg) => {
  const links = [...msg.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  outbox.push({ ...msg, links });
  if (outbox.length > 50) outbox.shift();
  console.log(`📧 [console email] to=${msg.to} subject="${msg.subject}" link=${links[0] ?? "-"}`);
};

if (PROVIDER === "sendgrid") sgMail.setApiKey(process.env.SENDGRID_API_KEY);

export const sendEmail = async ({ to, subject, html }) => {
  const msg = { to, from: FROM, subject, html };
  if (PROVIDER === "console") return sendToConsole(msg);
  if (PROVIDER === "smtp") return sendWithSmtp(msg);
  await sgMail.send(msg);
};

// ---------- templates ----------

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const layout = ({ heading, paragraphs, buttonText, buttonUrl, footnotes = [] }) => `
  <div style="font-family: Arial, sans-serif; background-color: #f9f9f9; padding: 20px;">
    <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 10px rgba(0,0,0,0.1);">
      <div style="background-color: #4f46e5; color: #ffffff; text-align: center; padding: 30px;">
        <h1 style="margin: 0; font-size: 24px;">${heading}</h1>
      </div>
      <div style="padding: 30px; color: #333333;">
        ${paragraphs.map((p) => `<p style="font-size: 16px;">${p}</p>`).join("")}
        <div style="text-align: center; margin: 30px 0;">
          <a href="${buttonUrl}" target="_blank" style="background-color: #4f46e5; color: #ffffff; text-decoration: none; padding: 15px 25px; border-radius: 5px; font-weight: bold; display: inline-block;">
            ${buttonText}
          </a>
        </div>
        <p style="font-size: 13px; color: #555555;">If the button doesn't work, open this link:<br/><a href="${buttonUrl}">${buttonUrl}</a></p>
        ${footnotes.map((p) => `<p style="font-size: 14px; color: #555555;">${p}</p>`).join("")}
      </div>
      <div style="background-color: #f3f4f6; text-align: center; padding: 15px; font-size: 12px; color: #777777;">
        © ${new Date().getFullYear()} VEDA. All rights reserved.
      </div>
    </div>
  </div>
`;

export const sendVerificationEmail = (email, token) =>
  sendEmail({
    to: email,
    subject: "Verify your VEDA account",
    html: layout({
      heading: "Welcome to VEDA 🎓",
      paragraphs: [
        "Hello,",
        "Thank you for signing up! Please verify your email to activate your VEDA account.",
      ],
      buttonText: "Verify Email",
      buttonUrl: `${CLIENT_URL}/verify/${token}`,
      footnotes: [
        "This verification link will expire in 24 hours.",
        "If you did not sign up, please ignore this email.",
      ],
    }),
  });

export const sendPasswordResetEmail = (email, token) =>
  sendEmail({
    to: email,
    subject: "Reset your VEDA password",
    html: layout({
      heading: "Reset your password",
      paragraphs: ["Hello,", "We received a request to reset the password for your VEDA account."],
      buttonText: "Choose a new password",
      buttonUrl: `${CLIENT_URL}/reset-password/${token}`,
      footnotes: [
        "This link will expire in 30 minutes and can be used once.",
        "If you didn't ask for this, you can ignore this email — your password won't change.",
      ],
    }),
  });

export const sendInviteEmail = (email, token, { fullName, invitedBy, collegeName }) =>
  sendEmail({
    to: email,
    subject: "You've been invited to VEDA",
    html: layout({
      heading: "You're invited to VEDA 🎓",
      paragraphs: [
        `Hello ${escapeHtml(fullName)},`,
        `${escapeHtml(invitedBy)} has added you as an administrator of <b>${escapeHtml(collegeName)}</b> on VEDA.`,
        "Set a password to activate your account.",
      ],
      buttonText: "Set your password",
      buttonUrl: `${CLIENT_URL}/reset-password/${token}`,
      footnotes: ["This link will expire in 24 hours."],
    }),
  });
