import api from "./client";

export const checkAuth = () => api.get("/user/check");
export const login = (credentials) => api.post("/user/login", credentials);
export const signup = (data) => api.post("/user/signup", data);
export const logout = () => api.post("/user/logout", {});
export const verifyEmail = (token) => api.get(`/user/verify/${token}`);
