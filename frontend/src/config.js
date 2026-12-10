// Backend origin. Override with VITE_API_URL in frontend/.env (e.g. http://localhost:3000).
export const BACKEND_URL = (import.meta.env.VITE_API_URL || "https://veda-bj5v.onrender.com").replace(/\/$/, "");
