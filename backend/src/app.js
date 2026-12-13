import path from "path";
import express from "express";
import cookieParser from "cookie-parser";
import compression from "compression";
import cors from "cors";
import apiRoutes from "./routes/index.js";
import { sendServerError } from "./services/serverError.service.js";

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

// Errors no route answered: malformed JSON, failed uploads (multer's own errors are
// answered in upload.middleware.js), anything thrown outside a try. Express's own handler
// would send the stack trace (unless NODE_ENV=production).
// (Express treats a function as an error handler only when it takes all 4 parameters.)
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  // Client errors Express marks as safe to show (e.g. "request entity too large", bad JSON)
  const status = err.status || err.statusCode;
  if (status >= 400 && status < 500) {
    return res.status(status).json({ message: err.expose ? err.message : "Bad request" });
  }

  sendServerError(res, err);
});

export default app;
