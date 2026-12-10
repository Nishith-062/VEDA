import api from "./client";

export const subscribeToPush = (subscription) => api.post("/notifications/subscribe", subscription);
export const notifyLiveClassStarted = () => api.post("/notifications/notify", {});
