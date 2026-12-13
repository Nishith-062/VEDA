import mongoose from "mongoose";
import LectureNotes from "../models/lectureNotes.model.js";
import { lectureModel } from "../services/aiJobs.service.js";
import { sendServerError } from "../services/serverError.service.js";

// A2 — AI notes. Students read them; the lecture's teacher can edit or hide them.

const LECTURE_TYPES = ["audio", "video"];
const valid = (req) => LECTURE_TYPES.includes(req.params.lectureType) && mongoose.Types.ObjectId.isValid(req.params.id);
const isOwner = (req) =>
  req.user.role === "Teacher" &&
  lectureModel(req.params.lectureType).exists({ _id: req.params.id, faculty_id: req.user._id });
const findNotes = (req) => LectureNotes.findOne({ lectureType: req.params.lectureType, lectureId: req.params.id });

const publicFields = (n) => ({
  lectureType: n.lectureType,
  lectureId: n.lectureId,
  version: n.version,
  language: n.language,
  summary: n.summary,
  keyPoints: n.keyPoints,
  sections: n.sections,
  hidden: n.hidden,
  editedByTeacher: n.editedByTeacher,
});

// GET /api/lectures/:lectureType/:id/notes[?v=<version>]
export const getNotes = async (req, res) => {
  if (!valid(req)) return res.status(404).json({ message: "Notes not found" });
  try {
    const notes = await findNotes(req).lean();
    if (!notes || (notes.hidden && !(await isOwner(req)))) return res.status(404).json({ message: "Notes not found" });

    const versioned = Number(req.query.v) === notes.version;
    res.set("Cache-Control", versioned ? "private, max-age=31536000, immutable" : "no-cache");
    res.status(200).json(publicFields(notes));
  } catch (err) {
    sendServerError(res, err);
  }
};

const cleanList = (list, max) =>
  (Array.isArray(list) ? list : [])
    .filter((p) => typeof p === "string" && p.trim())
    .slice(0, max)
    .map((p) => p.trim().slice(0, 500));

// PUT /api/lectures/:lectureType/:id/notes { summary, keyPoints, sections: [{ points }] }
export const updateNotes = async (req, res) => {
  if (!valid(req) || !(await isOwner(req))) return res.status(404).json({ message: "Notes not found" });
  try {
    const notes = await findNotes(req);
    if (!notes) return res.status(404).json({ message: "Notes not found" });

    const { summary, keyPoints, sections } = req.body || {};
    if (typeof summary === "string") notes.summary = summary.trim().slice(0, 3000);
    if (keyPoints !== undefined) notes.keyPoints = cleanList(keyPoints, 12);
    if (Array.isArray(sections)) {
      notes.sections = notes.sections.map((s, i) =>
        sections[i] ? { slideNumber: s.slideNumber, startTime: s.startTime, points: cleanList(sections[i].points, 8) } : s
      );
    }
    notes.editedByTeacher = true; // regenerating will no longer overwrite them
    notes.version += 1;
    await notes.save();
    res.status(200).json(publicFields(notes));
  } catch (err) {
    sendServerError(res, err);
  }
};

// POST /api/lectures/:lectureType/:id/notes/visibility { hidden: true|false }
export const setNotesVisibility = async (req, res) => {
  if (!valid(req) || !(await isOwner(req))) return res.status(404).json({ message: "Notes not found" });
  try {
    const notes = await findNotes(req);
    if (!notes) return res.status(404).json({ message: "Notes not found" });
    notes.hidden = !!req.body?.hidden;
    notes.version += 1; // students' cached copies refresh
    await notes.save();
    res.status(200).json({ hidden: notes.hidden, version: notes.version });
  } catch (err) {
    sendServerError(res, err);
  }
};
