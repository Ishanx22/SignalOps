import { Router } from "express";

import {
  submitEvent,
  fetchEvent
} from "../controllers/event.controller.js";

import {
  authenticate
} from "../middleware/auth.middleware.js";

import {
  rateLimit
} from "../middleware/rate-limit.middleware.js";

const router = Router();

router.use(authenticate);
router.use(rateLimit);

router.post("/", submitEvent);
router.get("/:id", fetchEvent);

export default router;
