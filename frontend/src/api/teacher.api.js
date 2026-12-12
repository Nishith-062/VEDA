import api from "./client";

// The logged-in teacher's courses
export const getMyCourses = () => api.get("/teacher/courses");

// The teacher's recent lectures with transcript status
export const getMyLectures = () => api.get("/teacher/lectures");

// Insights (A8) for one of the teacher's courses, and for one lecture
export const getCourseInsights = (courseId) => api.get(`/teacher/courses/${courseId}/insights`);
export const getLectureInsights = (lectureType, id) => api.get(`/teacher/lectures/${lectureType}/${id}/insights`);
