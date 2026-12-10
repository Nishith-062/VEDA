import User from "../models/user.model.js";
import { verifyToken } from "../services/token.service.js";

// Requires a valid session (cookie or "Authorization: Bearer <token>") and sets req.user.
export const protectRoute = async (req, res, next) => {
  const token = req.cookies.jwt || req.headers.authorization?.split(" ")[1];
  if (!token) {
    return res.status(401).json({ message: "Unauthorized - No Token Provided" });
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch {
    return res.status(401).json({ message: "Unauthorized - Invalid Token" });
  }

  try {
    const user = await User.findById(decoded.userId).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not Found" });
    }

    // Tokens issued before the last password change are no longer valid
    if (user.passwordChangedAt && decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
      return res.status(401).json({ message: "Session expired - please log in again" });
    }

    if (user.approvalStatus === "pending") {
      return res.status(403).json({ code: "PENDING_APPROVAL", message: "Your account is waiting for admin approval." });
    }

    req.user = user;
    next();
  } catch (error) {
    console.log("Error in protectRoute middleware:", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
};
