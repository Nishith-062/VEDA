// Small helpers shared by the command-line scripts in this folder.
import mongoose from "mongoose";
import "../config/env.js";

// Parses "--key value" pairs (and bare "--flag") from process.argv.
export const parseArgs = (argv = process.argv.slice(2)) => {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) args[key] = true;
    else args[key] = argv[++i];
  }
  return args;
};

export const connect = async () => {
  if (!process.env.MONGODB_URL) {
    console.error("❌ MONGODB_URL is not set in backend/.env");
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URL);
};

export const disconnect = () => mongoose.disconnect();
