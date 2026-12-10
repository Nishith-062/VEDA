import fs from "fs";
import ffmpeg from "fluent-ffmpeg";
import ffmpegStatic from "ffmpeg-static";
import streamifier from "streamifier";
import cloudinary from "../config/cloudinary.js";

// Use FFMPEG_PATH if set, otherwise the binary bundled by ffmpeg-static (so hosts without a
// system ffmpeg still work), otherwise whatever "ffmpeg" is on the PATH.
const ffmpegPath = process.env.FFMPEG_PATH || ffmpegStatic;
if (ffmpegPath) ffmpeg.setFfmpegPath(ffmpegPath);

// Speech-optimised audio: Opus, mono, 24 kbps (~11 MB per hour). See docs/design.md (L1).
export const SPEECH_AUDIO = {
  bitrate: "24k",
  extension: "webm",
  mime: "audio/webm; codecs=opus",
};

// Compresses a video with H.264 and resolves once the output file is written.
export const compressVideo = (inputPath, outputPath) =>
  new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .outputOptions(["-c:v libx264", "-preset medium", "-crf 32", "-movflags faststart"])
      .save(outputPath)
      .on("end", () => resolve(outputPath))
      .on("error", reject);
  });

// Re-encodes any audio (or the audio track of a video) as speech-optimised Opus/WebM.
export const transcodeSpeech = (inputPath, outputPath) =>
  new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .noVideo()
      .audioChannels(1)
      .audioCodec("libopus")
      .audioBitrate(SPEECH_AUDIO.bitrate)
      // voip tuning suits speech; constrained VBR keeps the bitrate close to the target
      .outputOptions(["-application voip", "-vbr constrained"])
      .format("webm")
      .save(outputPath)
      .on("end", () => resolve(outputPath))
      .on("error", reject);
  });

// Uploads a file from disk to Cloudinary. Audio and video both use resource_type "video".
// Resolves with { url, bytes, duration } (duration in seconds, when Cloudinary reports it).
export const uploadFileToCloudinary = async (filePath, folder, resourceType = "image") => {
  const result = await cloudinary.uploader.upload(filePath, { folder, resource_type: resourceType });
  return { url: result.secure_url, bytes: result.bytes, duration: result.duration };
};

// Uploads an in-memory buffer to Cloudinary and resolves with its secure URL.
export const uploadBufferToCloudinary = (buffer, folder, resourceType = "image") =>
  new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      { folder, resource_type: resourceType },
      (error, result) => {
        if (error) return reject(error);
        resolve(result.secure_url);
      }
    );
    streamifier.createReadStream(buffer).pipe(uploadStream);
  });

// Deletes temp files, ignoring ones that are already gone.
export const removeFiles = (...paths) => {
  for (const p of paths) {
    if (p && fs.existsSync(p)) fs.unlinkSync(p);
  }
};
