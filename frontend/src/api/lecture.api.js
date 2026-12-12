import api from "./client";

// Video lectures
export const uploadVideoLecture = (formData, config) => api.post("/lectures", formData, config);
export const getVideoLecture = (id) => api.get(`/lectures/video/${id}`);

// Audio + slides lectures
export const uploadAudioLecture = (formData, config) =>
  api.post("/lectures/upload", formData, config);
export const getAudioLecture = (id) => api.get(`/lectures/audio/${id}`);

// AI results. lectureType: "audio" | "video"; pass the version from the lecture's
// transcript status so the browser can cache the response for good.
export const getTranscript = (lectureType, id, version) =>
  api.get(`/lectures/${lectureType}/${id}/transcript`, { params: version ? { v: version } : {} });
export const retryAi = (lectureType, id) => api.post(`/lectures/${lectureType}/${id}/ai/retry`, {});

// Slide timing review (A4) — the lecture's teacher only
export const getLectureReview = (id) => api.get(`/lectures/audio/${id}/review`);
export const saveSlideTimings = (id, startTimes) => api.put(`/lectures/audio/${id}/timings`, { startTimes });
export const publishLecture = (id) => api.post(`/lectures/audio/${id}/publish`, {});

// AI notes (A2)
export const getNotes = (lectureType, id, version) =>
  api.get(`/lectures/${lectureType}/${id}/notes`, { params: version ? { v: version } : {} });
export const updateNotes = (lectureType, id, notes) => api.put(`/lectures/${lectureType}/${id}/notes`, notes);
export const setNotesHidden = (lectureType, id, hidden) =>
  api.post(`/lectures/${lectureType}/${id}/notes/visibility`, { hidden });

// Practice quizzes (A5). Students: the published quiz (pass the version from the lecture list
// so the browser caches it for good). The lecture's teacher: draft, publish, hide, regenerate.
export const getQuiz = (lectureType, id, version) =>
  api.get(`/lectures/${lectureType}/${id}/quiz`, { params: version ? { v: version } : {} });
export const getQuizDraft = (lectureType, id) => api.get(`/lectures/${lectureType}/${id}/quiz/draft`);
export const saveQuizDraft = (lectureType, id, questions) => api.put(`/lectures/${lectureType}/${id}/quiz/draft`, { questions });
export const publishQuiz = (lectureType, id, questions) => api.post(`/lectures/${lectureType}/${id}/quiz/publish`, { questions });
export const setQuizHidden = (lectureType, id, hidden) => api.post(`/lectures/${lectureType}/${id}/quiz/visibility`, { hidden });
export const generateQuizDraft = (lectureType, id) => api.post(`/lectures/${lectureType}/${id}/quiz/generate`, {});
