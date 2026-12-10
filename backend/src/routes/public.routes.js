import express from "express";
import { getColleges } from "../controllers/public.controller.js";

const router = express.Router();

router.get("/colleges", getColleges);

export default router;
