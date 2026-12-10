import api from "./client";

export const getDepartments = () => api.get("/admin/departments");
export const getDepartment = (id) => api.get(`/admin/departments/${id}`);
export const createDepartment = (data) => api.post("/admin/departments", data);

export const createStudent = (data) => api.post("/admin/students", data);
export const deleteStudent = (id) => api.delete(`/admin/students/${id}`);

export const createTeacher = (data) => api.post("/admin/faculty", data);
export const deleteTeacher = (id) => api.delete(`/admin/teachers/${id}`);

export const createCourse = (data) => api.post("/admin/courses", data);

// Teacher sign-up approvals
export const getPendingTeachers = () => api.get("/admin/teachers/pending");
export const approveTeacher = (id) => api.post(`/admin/teachers/${id}/approve`, {});
export const rejectTeacher = (id) => api.post(`/admin/teachers/${id}/reject`, {});

// Admin invites
export const inviteAdmin = (data) => api.post("/admin/admins", data);
