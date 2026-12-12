import mongoose from "mongoose";

// AI-generated notes for a lecture (A2), editable or hideable by the teacher.
const lectureNotesSchema = new mongoose.Schema(
  {
    lectureType: { type: String, enum: ["audio", "video"], required: true },
    lectureId: { type: mongoose.Schema.Types.ObjectId, required: true },
    version: { type: Number, default: 1 }, // bumps on every change; part of the cache URL
    language: { type: String },
    model: { type: String },
    summary: { type: String, default: "" },
    keyPoints: [{ type: String }],
    // Audio lectures: notes per slide. Video lectures: per part of the video (startTime in seconds).
    sections: [
      {
        _id: false,
        slideNumber: Number,
        startTime: Number,
        points: [String],
      },
    ],
    hidden: { type: Boolean, default: false },
    editedByTeacher: { type: Boolean, default: false },
  },
  { timestamps: true }
);

lectureNotesSchema.index({ lectureType: 1, lectureId: 1 }, { unique: true });

const LectureNotes = mongoose.model("LectureNotes", lectureNotesSchema, "lecture_notes");
export default LectureNotes;
