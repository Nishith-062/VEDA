import api from "./client";

export const getMyCourses = () => api.get("/students/courses");
export const getCourseLectures = (courseId) => api.get(`/students/courses/${courseId}/lectures`);
export const getCourseAudioLectures = (courseId) =>
  api.get(`/students/audiocourses/${courseId}/lectures`);
