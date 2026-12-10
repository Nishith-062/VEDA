import api from "./client";

// Video lectures
export const uploadVideoLecture = (formData, config) => api.post("/lectures", formData, config);

// Audio + slides lectures
export const uploadAudioLecture = (formData, config) =>
  api.post("/lectures/upload", formData, config);
export const getAudioLecture = (id) => api.get(`/lectures/audio/${id}`);

// AI results. lectureType: "audio" | "video"; pass the version from the lecture's
// transcript status so the browser can cache the response for good.
export const getTranscript = (lectureType, id, version) =>
  api.get(`/lectures/${lectureType}/${id}/transcript`, { params: version ? { v: version } : {} });
export const retryAi = (lectureType, id) => api.post(`/lectures/${lectureType}/${id}/ai/retry`, {});
