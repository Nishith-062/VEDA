import axios from "axios";
import { BACKEND_URL } from "../config";
import { useAuthStore } from "../store/useAuthStore";

// Shared axios instance for every VEDA backend call.
// - sends the auth cookie (withCredentials)
// - also sends the JWT as a Bearer header, for browsers that block cross-site cookies
// Use plain `axios` (not this) for third-party URLs such as Cloudinary downloads.
const api = axios.create({
  baseURL: `${BACKEND_URL}/api`,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  // Read lazily: the store module imports this file, so it is only safe to touch at request time.
  const token = useAuthStore.getState().token;
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
