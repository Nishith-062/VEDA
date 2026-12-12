import mongoose from "mongoose";
import sharp from "sharp";
import AudioLecture from "../models/audioLecture.model.js";
import { resolveTeacherCourse } from "../services/course.service.js";
import { enqueueQuietly, LANGUAGES } from "../services/aiJobs.service.js";
import { withAiStatus } from "../services/transcript.service.js";
import {
  SPEECH_AUDIO,
  transcodeSpeech,
  uploadFileToCloudinary,
  uploadBufferToCloudinary,
  removeFiles,
} from "../services/media.service.js";

// Keep the uploaded original next to the Opus copy, for browsers that can't play Opus.
// Set AUDIO_KEEP_ORIGINAL=false to save Cloudinary storage once that's not needed.
const keepOriginalAudio = () => process.env.AUDIO_KEEP_ORIGINAL !== "false";

// Converts "SS", "MM:SS" or "H:MM:SS" (or a number) to seconds.
const timeStringToSeconds = (timeStr) => {
  if (typeof timeStr === "number") return timeStr;
  const parts = String(timeStr).split(":").map(Number);
  if (parts.some(isNaN)) return 0; // fallback
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0];
};

// Transcodes the uploaded audio to speech-optimised Opus and uploads it.
// If transcoding fails for any reason, the original file is used instead.
const storeLectureAudio = async (audioFile) => {
  const opusPath = `${audioFile.path}.speech.${SPEECH_AUDIO.extension}`;
  let opus = null;
  try {
    await transcodeSpeech(audioFile.path, opusPath);
    opus = await uploadFileToCloudinary(opusPath, "veda/audio", "video");
  } catch (err) {
    console.warn("Speech transcoding failed; storing the original audio instead:", err.message);
  } finally {
    removeFiles(opusPath);
  }

  const original =
    !opus || keepOriginalAudio()
      ? await uploadFileToCloudinary(audioFile.path, "veda/audio", "video")
      : null;

  const primary = opus || original;
  return {
    audio: primary.url,
    audioMime: opus ? SPEECH_AUDIO.mime : audioFile.mimetype,
    audioBytes: primary.bytes,
    audioOriginal: opus && original ? original.url : undefined,
    duration: primary.duration,
  };
};

// Students only see published lectures; older lectures have no status (= published).
export const PUBLISHED = { status: { $nin: ["processing", "review"] } };

// POST /api/lectures/upload — slides (converted to WebP) + audio.
// Slide timings are either typed by the teacher (`timestamps`) or, with autoTiming=true,
// suggested later by the AI worker and reviewed by the teacher before publishing (A4).
export const uploadAudioLecture = async (req, res) => {
  const audioFile = req.files?.audio?.[0];
  const slideFiles = req.files?.slides || [];

  try {
    const { title, timestamps } = req.body;
    const autoTiming = req.body.autoTiming === "true";

    if (!title || !audioFile || !slideFiles.length || (!autoTiming && !timestamps))
      return res.status(400).json({ message: "All fields are required" });

    let parsedTimestamps = [];
    if (!autoTiming) {
      try {
        parsedTimestamps = JSON.parse(timestamps);
        if (!Array.isArray(parsedTimestamps)) throw new Error();
      } catch {
        return res.status(400).json({ message: "Timestamps must be a JSON array" });
      }
    }

    // Before any upload, so a wrong course never costs Cloudinary bandwidth
    const { course, error } = await resolveTeacherCourse(req.user._id, req.body.course_id);
    if (error) return res.status(error.status).json({ message: error.message });

    const slides = [];
    for (let i = 0; i < slideFiles.length; i++) {
      let webpBuffer;
      try {
        webpBuffer = await sharp(slideFiles[i].path).webp({ quality: 80 }).toBuffer();
      } catch (err) {
        console.warn(`Slide ${i + 1} conversion failed, skipping.`, err.message);
        continue;
      }

      const cloudUrl = await uploadBufferToCloudinary(webpBuffer, "veda/slides");
      slides.push({
        slideNumber: i + 1,
        slideUrl: cloudUrl,
        startTime: timeStringToSeconds(parsedTimestamps[i] || 0),
      });
    }

    const audio = await storeLectureAudio(audioFile);
    const uploadedBytes = [audioFile, ...slideFiles].reduce((sum, f) => sum + f.size, 0);

    // Until the AI suggests timings, space slides evenly so the review screen has a start
    if (autoTiming) {
      const step = audio.duration ? audio.duration / slides.length : 30;
      slides.forEach((s, i) => (s.startTime = Math.round(i * step)));
    }

    const language = LANGUAGES.includes(req.body.language) ? req.body.language : "auto";
    const lecture = await AudioLecture.create({
      title,
      faculty_id: req.user._id,
      course_id: course._id,
      course_name: course.course_name,
      originalSize: uploadedBytes / (1024 * 1024), // MB, same unit as video lectures
      ...audio,
      slides,
      language,
      status: autoTiming ? "processing" : "published",
    });

    // AI worker: transcript, then slide timing (auto) or notes (manual)
    await enqueueQuietly("transcribe", "audio", lecture._id, { language });

    res.status(201).json({
      message: "Lecture uploaded successfully",
      data: lecture,
    });
  } catch (err) {
    console.error("🔥 Cloud Upload Error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  } finally {
    removeFiles(audioFile?.path, ...slideFiles.map((f) => f.path));
  }
};

// GET /api/lectures/audio — all audio lectures.
export const getAudioLectures = async (req, res) => {
  try {
    const lectures = await AudioLecture.find(PUBLISHED);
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

    const lecture = await AudioLecture.findOne({ _id: id, ...PUBLISHED }).lean();
    if (!lecture) return res.status(404).json({ message: "Lecture not found" });

    const [withStatus] = await withAiStatus("audio", [lecture]);
    res.status(200).json({ message: "Successfully fetched lecture by ID", data: withStatus });
  } catch (err) {
    console.error("🔥 Fetch by ID Error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};
