import PushSubscription from "../models/pushSubscription.model.js";
import webpush from "../config/webpush.js";

// POST /api/notifications/subscribe — save or update the logged-in user's push subscription.
export const subscribe = async (req, res) => {
  try {
    const { endpoint, keys } = req.body;
    const userId = req.user._id;
    const role = req.user.role;

    if (!endpoint || !keys) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    // One subscription per device endpoint: update it if it already exists
    const existing = await PushSubscription.findOne({ endpoint });

    if (existing) {
      existing.userId = userId;
      existing.role = role;
      existing.keys = keys;
      await existing.save();
      return res.status(200).json({ message: "Subscription updated successfully" });
    }

    const subscription = new PushSubscription({ userId, role, endpoint, keys });
    await subscription.save();

    return res.status(200).json({ message: "Subscribed successfully" });
  } catch (error) {
    console.error("❌ Subscribe error:", error);

    if (error.code === 11000) {
      return res.status(409).json({ message: "Subscription already exists" });
    }

    return res.status(500).json({
      message: "Not able to subscribe notifications",
      error: error.message,
    });
  }
};

// POST /api/notifications/notify — push "live class started" to every subscriber.
export const notifyAll = async (req, res) => {
  try {
    const subscriptions = await PushSubscription.find();
    const payload = JSON.stringify({
      title: "Live Class Started 🎥",
      body: `Your teacher ${req.user.fullName} has started a live class`,
    });

    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload);
          console.log("✅ Push sent to:", sub.endpoint);
        } catch (err) {
          console.error("❌ Push failed:", err);

          // Remove dead subscriptions (410 Gone or 404 Not Found)
          if (err.statusCode === 410 || err.statusCode === 404) {
            await PushSubscription.deleteOne({ _id: sub._id });
          }
        }
      })
    );

    res.json({ message: "Notifications sent!" });
  } catch (err) {
    console.error("❌ Notify route error:", err);
    res.status(500).json({ error: err.message });
  }
};
