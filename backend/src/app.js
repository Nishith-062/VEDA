import path from "path";
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import apiRoutes from "./routes/index.js";

const app = express();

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

app.use(express.json());
app.use(cookieParser());

app.use("/slideuploads", express.static(path.join(process.cwd(), "slideuploads")));
app.use("/api", apiRoutes);

export default app;
