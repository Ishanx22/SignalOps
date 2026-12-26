import type {
  Request,
  Response,
  NextFunction
} from "express";

import { timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";

const expectedKey = Buffer.from(env.API_KEY);

export function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const providedKey = req.get("x-api-key");

  if (!providedKey) {
    res.status(401).json({
      error: "Unauthorized"
    });
    return;
  }

  const suppliedKey = Buffer.from(providedKey);

  const valid =
    suppliedKey.length === expectedKey.length &&
    timingSafeEqual(suppliedKey, expectedKey);

  if (!valid) {
    res.status(401).json({
      error: "Unauthorized"
    });
    return;
  }

  next();
}
