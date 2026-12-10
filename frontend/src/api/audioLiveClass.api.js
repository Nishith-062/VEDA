import api from "./client";

// Teacher
export const getTeacherAudioClasses = () => api.get("/Audioclass-live");
export const scheduleAudioClass = (formData) => api.post("/Audioclass-live", formData);
export const startAudioClass = (id) => api.post(`/Audioclass-live/start/${id}`, {});
export const endAudioClass = (id) => api.post(`/Audioclass-live/${id}/end`, {});

// Student
export const getScheduledAudioClasses = () => api.get("/Audioclass-live/scheduleAudio");
export const joinAudioClass = (id) => api.get(`/Audioclass-live/${id}/join`);
