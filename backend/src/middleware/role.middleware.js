import mongoose from "mongoose";
import { sendServerError } from "../services/serverError.service.js";

// Use after protectRoute. Allows the request only if req.user has one of the given roles.
export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      return res.status(403).json({ message: "Forbidden - insufficient role" });
    }
    next();
  };

// Use after protectRoute. Allows the request only if the document with id req.params.id
// in `Model` belongs to the logged-in teacher (its faculty_id is req.user._id).
export const requireOwner = (Model) => async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Class not found" });
    }

    const doc = await Model.findById(id).select("faculty_id");
    if (!doc) return res.status(404).json({ message: "Class not found" });

    if (!doc.faculty_id.equals(req.user._id)) {
      return res.status(403).json({ message: "Forbidden - you do not own this class" });
    }
    next();
  } catch (error) {
    sendServerError(res, error);
  }
};
