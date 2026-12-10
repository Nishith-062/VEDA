import api from "./client";

// Colleges with their departments, for the signup form
export const getColleges = () => api.get("/public/colleges");
