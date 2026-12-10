import api from "./client";

// The logged-in teacher's courses
export const getMyCourses = () => api.get("/teacher/courses");
