import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { fetchMetrics } from "../controllers/metrics.controller.js";
import { fetchPublicMetrics } from "../controllers/public-metrics.controller.js";

const router = Router();

router.get("/public", fetchPublicMetrics);

router.use(authenticate);

router.get("/", fetchMetrics);

export default router;
