import path from "path";
import fs from "fs";
import cloudinary from "../config/cloudinary.js";
import Lecture from "../models/videoLecture.model.js";
import Course from "../models/course.model.js";
import { compressVideo, getDuration } from "../services/media.service.js";
import { UPLOAD_DIR } from "../middleware/upload.middleware.js";

const COMPRESSED_DIR = path.join(UPLOAD_DIR, "compressed");

const removeFile = (filePath) => filePath && fs.existsSync(filePath) && fs.unlinkSync(filePath);

// POST /api/lectures — compress the uploaded video, push it to Cloudinary, save the lecture.
export const uploadVideoLecture = async (req, res) => {
  if (!req.file)
    return res.status(400).json({ success: false, error: "No file uploaded" });

  const inputPath = req.file.path;
  const outputPath = path.join(COMPRESSED_DIR, `${Date.now()}_compressed.mp4`);

  try {
    if (!fs.existsSync(COMPRESSED_DIR)) fs.mkdirSync(COMPRESSED_DIR, { recursive: true });
    await compressVideo(inputPath, outputPath);
  } catch (err) {
    console.error(err);
    removeFile(outputPath);
    removeFile(inputPath);
    return res
      .status(500)
      .json({ success: false, error: "Compression failed: " + err.message });
  }

  try {
    const duration = await getDuration(outputPath);

    const result = await cloudinary.uploader.upload(outputPath, {
      resource_type: "video",
    });

    const course = await Course.findOne({ faculty_id: req.user._id }).select("_id course_name");
    if (!course) throw new Error("Course not found for faculty");

    const newLecture = new Lecture({
      faculty_id: req.user._id,
      title: req.body.title,
      originalSize: req.file.size / (1024 * 1024),
      compressedSize: fs.statSync(outputPath).size / (1024 * 1024),
      url: result.secure_url,
      course_id: course._id,
      course_name: course.course_name,
      duration,
    });

    await newLecture.save();

    res.status(200).json({ success: true, url: result.secure_url });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  } finally {
    removeFile(outputPath);
    removeFile(inputPath);
  }
};

// GET /api/lectures — all video lectures.
export const getVideoLectures = async (req, res) => {
  try {
    const videos = await Lecture.find();
    res.status(200).json({ success: true, data: videos });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};
