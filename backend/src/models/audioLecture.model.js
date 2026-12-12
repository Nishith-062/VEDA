import mongoose from "mongoose";

const slideSchema = new mongoose.Schema({
  slideNumber: { type: Number, required: true },
  slideUrl: { type: String, required: true },
  startTime: { type: Number, required: true },
  // Automatic slide timing (A4): the AI's suggestion and how sure it is (0-1)
  suggestedStartTime: { type: Number },
  confidence: { type: Number },
});

const lectureSchema = new mongoose.Schema({
  title: { type: String, required: true },
  faculty_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  originalSize: {
    type: Number,
    required: true,
  },
  course_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Course",
    required: true,
  },
  course_name: {
    type: String,
  },
  duration: {
    type: Number,
  },
  // processing → review → published (A4). Older lectures have no status = published.
  status: { type: String, enum: ["processing", "review", "published"] },
  language: { type: String, enum: ["auto", "hi", "en"], default: "auto" },
  audio: { type: String, required: true }, // speech-optimised Opus/WebM when transcoding worked
  audioMime: { type: String }, // e.g. "audio/webm; codecs=opus"; missing on older lectures
  audioBytes: { type: Number },
  audioOriginal: { type: String }, // the file as uploaded, for browsers that can't play Opus
  slideBytes: { type: Number }, // total size of the WebP slides, for download size estimates (L2)
  slides: [slideSchema], // must match backend 'slides'
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model(
  "Slide_AudioLecture",
  lectureSchema,
  "myLecturesCollection"
);
