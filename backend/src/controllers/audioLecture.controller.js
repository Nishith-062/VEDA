import mongoose from "mongoose";
import sharp from "sharp";
import AudioLecture from "../models/audioLecture.model.js";
import Course from "../models/course.model.js";
import { uploadBufferToCloudinary } from "../services/media.service.js";

// Converts "SS", "MM:SS" or "H:MM:SS" (or a number) to seconds.
const timeStringToSeconds = (timeStr) => {
  if (typeof timeStr === "number") return timeStr;
  const parts = timeStr.split(":").map(Number);
  if (parts.some(isNaN)) return 0; // fallback
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0];
};

// POST /api/lectures/upload — slides (converted to WebP) + audio, synced by timestamps.
export const uploadAudioLecture = async (req, res) => {
  try {
    const { title, timestamps } = req.body;

    if (!title || !req.files?.audio || !req.files?.slides || !timestamps)
      return res.status(400).json({ message: "All fields are required" });

    let parsedTimestamps;
    try {
      parsedTimestamps = JSON.parse(timestamps);
    } catch {
      return res.status(400).json({ message: "Timestamps must be a JSON array" });
    }

    const course = await Course.findOne({ faculty_id: req.user._id }).select("_id course_name");
    if (!course) {
      return res
        .status(400)
        .json({ message: "No course is assigned to you yet. Ask your admin to create one." });
    }
    const slides = [];

    for (let i = 0; i < req.files.slides.length; i++) {
      const slideFile = req.files.slides[i];
      let webpBuffer;
      try {
        webpBuffer = await sharp(slideFile.buffer).webp({ quality: 80 }).toBuffer();
      } catch (err) {
        console.warn(`Slide ${i + 1} conversion failed, skipping.`, err.message);
        continue; // skip this slide if conversion fails
      }

      const cloudUrl = await uploadBufferToCloudinary(webpBuffer, "veda/slides");
      slides.push({
        slideNumber: i + 1,
        slideUrl: cloudUrl,
        startTime: timeStringToSeconds(parsedTimestamps[i] || 0),
      });
    }

    const audioFile = req.files.audio[0];
    const audioUrl = await uploadBufferToCloudinary(audioFile.buffer, "veda/audio", "auto");

    const uploadedBytes = [audioFile, ...req.files.slides].reduce((sum, f) => sum + f.size, 0);

    const lecture = new AudioLecture({
      title,
      faculty_id: req.user._id,
      course_id: course._id,
      course_name: course.course_name,
      originalSize: uploadedBytes / (1024 * 1024), // MB, same unit as video lectures
      audio: audioUrl,
      slides,
    });

    await lecture.save();

    res.status(201).json({
      message: "Lecture uploaded successfully",
      data: lecture,
    });
  } catch (err) {
    console.error("🔥 Cloud Upload Error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// GET /api/lectures/audio — all audio lectures.
export const getAudioLectures = async (req, res) => {
  try {
    const lectures = await AudioLecture.find();
    res.status(200).json({ message: "Successfully retrieved audio lectures", data: lectures });
  } catch (err) {
    console.error("🔥 Fetch Error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// GET /api/lectures/audio/:id — one audio lecture.
export const getAudioLectureById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id))
      return res.status(400).json({ message: "Invalid lecture ID" });

    const lecture = await AudioLecture.findById(id);
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });

    res.status(200).json({ message: "Successfully fetched lecture by ID", data: lecture });
  } catch (err) {
    console.error("🔥 Fetch by ID Error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};
