import PushSubscription from "../models/pushSubscription.model.js";
import webpush from "../config/webpush.js";

// Best-effort web push to every device a user subscribed. Never throws.
export const sendPushToUser = async (userId, payload) => {
  try {
    const subs = await PushSubscription.find({ userId });
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload));
        } catch (err) {
          if (err.statusCode === 404 || err.statusCode === 410) await PushSubscription.deleteOne({ _id: sub._id });
        }
      })
    );
  } catch (err) {
    console.error("Push failed:", err.message);
  }
};
