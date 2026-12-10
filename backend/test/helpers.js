// Test harness: in-memory MongoDB + the real Express app on a random port.
// Import this BEFORE anything from src/, so the env below is in place when config loads.
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import webpush from "web-push";

// config/webpush.js validates VAPID keys at import time
const vapid = webpush.generateVAPIDKeys();

const defaults = {
  JWT_SECRET: "test-jwt-secret",
  CLIENT_URL: "http://localhost:5173",
  EMAIL_PROVIDER: "console",
  LOGIN_RATE_LIMIT: "10000",
  EMAIL_RATE_LIMIT: "10000",
  RESET_RATE_LIMIT: "10000",
  WORKER_TOKEN: "test-worker-token",
  VAPID_SUBJECT: "mailto:test@example.com",
  VAPID_PUBLIC_KEY: vapid.publicKey,
  VAPID_PRIVATE_KEY: vapid.privateKey,
};
for (const [k, v] of Object.entries(defaults)) process.env[k] ??= v;

let mongod;
let server;
export let baseUrl;

export const start = async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URL = mongod.getUri();
  await mongoose.connect(process.env.MONGODB_URL);

  const { default: app } = await import("../src/app.js");
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
};

export const stop = async () => {
  server?.close();
  await mongoose.disconnect();
  await mongod?.stop();
};

// Small fetch wrapper: JSON in, { status, data, headers } out.
export const api = async (method, path, { token, body } = {}) => {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(baseUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Token from the most recent console-provider email to `to` (link ends with /<token>).
export const lastEmailToken = async (to) => {
  const { outbox } = await import("../src/services/email.service.js");
  const mail = [...outbox].reverse().find((m) => m.to === to);
  return mail ? mail.links[0].split("/").pop() : null;
};

export const emailCount = async (to) => {
  const { outbox } = await import("../src/services/email.service.js");
  return outbox.filter((m) => m.to === to).length;
};
