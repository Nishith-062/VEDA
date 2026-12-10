import fs from "fs";
import path from "path";
import AudioLiveClass from "../models/audioLiveClass.model.js";
import Course from "../models/course.model.js";
import cloudinary from "../config/cloudinary.js";
import { wsUrl, createRoom, deleteRoom, createAccessToken } from "../config/livekit.js";

const MAX_PAGES = 10;

// Teacher: schedule an audio + slides live class from an uploaded PDF.
export const scheduleAudioLiveClass = async (req, res) => {
  const pdfPath = req.file ? path.resolve(req.file.path) : null;

  try {
    const { title, starttime } = req.body;
    const faculty_id = req.user._id;

    if (!pdfPath) {
      return res.status(400).json({ error: "PDF file is required" });
    }

    // Check the course first so we don't upload to Cloudinary for nothing
    const course = await Course.findOne({ faculty_id }).select("_id");
    if (!course) {
      return res.status(400).json({
        success: false,
        message: "No course is assigned to you yet. Ask your admin to create one.",
      });
    }

    // Upload the PDF to Cloudinary as an image resource so pages can be rendered as PNGs
    const pdfUpload = await cloudinary.uploader.upload(pdfPath, {
      folder: "audio_slide_class",
      resource_type: "image",
    });

    if (!pdfUpload?.public_id) {
      return res.status(500).json({ error: "Failed to upload PDF" });
    }

    // One image URL per page (first MAX_PAGES pages)
    const slideUrls = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      slideUrls.push(
        cloudinary.url(pdfUpload.public_id, {
          resource_type: "image",
          format: "png",
          page,
          transformation: [{ width: 1024, crop: "scale" }],
        })
      );
    }

    if (!slideUrls.length) {
      return res.status(400).json({ error: "No slides generated" });
    }

    const newClass = await AudioLiveClass.create({
      faculty_id,
      course_id: course._id,
      title,
      startTime: starttime,
      streamId: "stream_" + Date.now(),
      slides: slideUrls,
      status: "scheduled",
    });

    return res.status(201).json({
      success: true,
      class: newClass,
    });
  } catch (err) {
    console.error("Error in scheduleAudioLiveClass:", err);
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  } finally {
    // Always remove the temp PDF, whatever happened above
    if (pdfPath && fs.existsSync(pdfPath)) fs.unlinkSync(pdfPath);
  }
};

// Teacher: their scheduled and live audio classes.
export const getTeacherAudioClasses = async (req, res) => {
  try {
    const classes = await AudioLiveClass.find({
      faculty_id: req.user._id,
      status: { $in: ["scheduled", "live"] },
    });
    res.json({ success: true, classes });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Student: all audio live classes.
export const getAudioLiveClasses = async (req, res) => {
  try {
    const classes = await AudioLiveClass.find({}).populate("faculty_id", "fullName email");
    res.json({ success: true, classes });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Teacher: start an audio class and get a publisher token.
export const startAudioClass = async (req, res) => {
  try {
    const { id } = req.params;

    const liveClass = await AudioLiveClass.findById(id);
    if (!liveClass) return res.status(404).send({ message: "class Not found" });

    await createRoom(liveClass.streamId);

    liveClass.status = "live";
    await liveClass.save();

    const token = await createAccessToken(req.user.fullName.toString(), {
      room: liveClass.streamId,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
    });

    return res.json({
      success: true,
      token,
      wsUrl,
      roomName: liveClass.streamId,
      class: liveClass,
    });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// Teacher: end an audio class and close its room.
export const endAudioClass = async (req, res) => {
  try {
    const { id } = req.params;
    const liveClass = await AudioLiveClass.findById(id);

    if (!liveClass) return res.status(404).json({ message: "Class not found" });

    liveClass.status = "ended";
    liveClass.endTime = new Date();
    await liveClass.save();

    await deleteRoom(liveClass.streamId);

    res.json({ success: true, class: liveClass });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Student: join a live audio class with a listen-only token.
export const joinAudioClass = async (req, res) => {
  try {
    const { id } = req.params;

    const liveClass = await AudioLiveClass.findById(id);

    if (!liveClass) return res.status(404).json({ message: "Class not found" });
    if (liveClass.status !== "live") {
      return res.status(400).json({ message: "Class is not live yet" });
    }

    const token = await createAccessToken(req.user.fullName.toString(), {
      room: liveClass.streamId,
      roomJoin: true,
      canPublish: false,
      canSubscribe: true,
    });

    return res.json({
      success: true,
      token,
      wsUrl,
      roomName: liveClass.streamId,
      class: liveClass,
    });
  } catch (e) {
    console.error("Error joining class:", e);
    res.status(500).json({ success: false, message: e.message });
  }
};
