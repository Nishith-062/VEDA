import api from "./client";

// Video lectures
export const uploadVideoLecture = (formData, config) => api.post("/lectures", formData, config);

// Audio + slides lectures
export const uploadAudioLecture = (formData, config) =>
  api.post("/lectures/upload", formData, config);
export const getAudioLecture = (id) => api.get(`/lectures/audio/${id}`);
