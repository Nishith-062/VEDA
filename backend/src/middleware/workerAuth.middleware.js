import crypto from "crypto";

// The AI worker authenticates with a shared secret (WORKER_TOKEN) in the X-Worker-Token header.
// User JWTs never work here, and a worker token never works on user routes.
export const requireWorker = (req, res, next) => {
  const expected = process.env.WORKER_TOKEN;
  if (!expected) return res.status(503).json({ message: "The AI worker API is disabled (WORKER_TOKEN not set)." });

  const given = String(req.headers["x-worker-token"] || "");
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  if (!given || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ message: "Invalid worker token" });

  next();
};
