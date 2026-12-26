import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { fetchMetrics } from "../controllers/metrics.controller.js";

const router = Router();

router.use(authenticate);

router.get("/", fetchMetrics);

export default router;
