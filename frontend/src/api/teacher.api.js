import api from "./client";

// The logged-in teacher's courses
export const getMyCourses = () => api.get("/teacher/courses");

// The teacher's recent lectures with transcript status
export const getMyLectures = () => api.get("/teacher/lectures");
