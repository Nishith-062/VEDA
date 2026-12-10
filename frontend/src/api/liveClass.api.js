import api from "./client";

// Teacher
export const getTeacherClasses = () => api.get("/live-class");
export const scheduleClass = (data) => api.post("/live-class", data);
export const startClass = (id) => api.post(`/live-class/${id}/start`, {});
export const endClass = (id) => api.post(`/live-class/${id}/end`, {});

// Student
export const getScheduledClasses = () => api.get("/live-class/schedule");
export const joinClass = (id) => api.get(`/live-class/${id}/join`);
