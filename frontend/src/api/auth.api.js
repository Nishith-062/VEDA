import api from "./client";

export const checkAuth = () => api.get("/user/check");
export const login = (credentials) => api.post("/user/login", credentials);
export const signup = (data) => api.post("/user/signup", data);
export const logout = () => api.post("/user/logout", {});

// Email verification
export const verifyEmail = (token) => api.get(`/user/verify/${token}`);
export const resendVerification = (email) => api.post("/user/resend-verification", { email });

// Passwords
export const forgotPassword = (email) => api.post("/user/forgot-password", { email });
export const resetPassword = (token, password) => api.post("/user/reset-password", { token, password });
export const changePassword = (currentPassword, newPassword) =>
  api.post("/user/change-password", { currentPassword, newPassword });
