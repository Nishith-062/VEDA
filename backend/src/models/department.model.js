import mongoose from "mongoose";

const departmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // unique per college (index below)
    description: String,
    college_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "College",
      required: true,
    },
    faculty: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    students: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    courses: [{ type: mongoose.Schema.Types.ObjectId, ref: "Course" }],
  },
  { timestamps: true }
);

// Two colleges may both have a "CSE" department; names only clash within one college.
departmentSchema.index({ college_id: 1, name: 1 }, { unique: true });

const Department = mongoose.model("Department", departmentSchema);
export default Department;
