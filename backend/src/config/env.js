// Loads backend/.env into process.env exactly once.
// Every module that reads process.env at import time imports this file first.
import dotenv from "dotenv";

dotenv.config();
