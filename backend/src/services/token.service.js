import jwt from "jsonwebtoken";
import "../config/env.js";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is not set. Add it to backend/.env (see .env.example).");
}

const TOKEN_TTL_DAYS = 7;

// Signs a session token for the user and sets it as an httpOnly cookie.
export const generateToken = (userId, res) => {
  const token = jwt.sign({ userId }, JWT_SECRET, {
    expiresIn: `${TOKEN_TTL_DAYS}d`,
  });

  res.cookie("jwt", token, {
    maxAge: TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    httpOnly: true, // not readable from JS (XSS)
    sameSite: "none", // frontend and backend are on different sites
    secure: true,
    path: "/",
  });

  return token;
};

// Returns the token payload, or throws if the token is invalid or expired.
export const verifyToken = (token) => jwt.verify(token, JWT_SECRET);
