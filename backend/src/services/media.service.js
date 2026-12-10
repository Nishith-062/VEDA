import ffmpeg from "fluent-ffmpeg";
import streamifier from "streamifier";
import cloudinary from "../config/cloudinary.js";

// Compresses a video with H.264 and resolves once the output file is written.
export const compressVideo = (inputPath, outputPath) =>
  new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .outputOptions(["-c:v libx264", "-preset medium", "-crf 32", "-movflags faststart"])
      .save(outputPath)
      .on("end", () => resolve(outputPath))
      .on("error", reject);
  });

// Returns a media file's duration in seconds.
export const getDuration = (filePath) =>
  new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) return reject(err);
      resolve(metadata.format.duration);
    });
  });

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
