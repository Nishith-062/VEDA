import path from "path";
import express from "express";
import cookieParser from "cookie-parser";
import compression from "compression";
import cors from "cors";
import apiRoutes from "./routes/index.js";

const app = express();

// Render (and most hosts) sit behind one proxy; needed for correct client IPs in rate limits
app.set("trust proxy", 1);

app.use(
  cors({
    origin: [
      "https://veda-gamma.vercel.app",
      "http://localhost:5173", // vite dev (default port)
      "http://localhost:5174",
      "http://localhost:4173",
    ],
    credentials: true,
  })
);

// gzip JSON/text responses (lists, transcripts); media is already compressed and skipped
app.use(compression());
app.use(express.json());
app.use(cookieParser());

app.use("/slideuploads", express.static(path.join(process.cwd(), "slideuploads")));
app.use("/api", apiRoutes);

export default app;
