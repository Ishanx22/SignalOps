import type {
  Request,
  Response,
  NextFunction
} from "express";

import { redis } from "../config/redis.js";

const LIMIT = 200;
const WINDOW_SECONDS = 60;
const KEY = "signalops:rate-limit:shared";

const RATE_LIMIT_SCRIPT = `
  local count = redis.call("INCR", KEYS[1])

  if count == 1 then
    redis.call("EXPIRE", KEYS[1], ARGV[1])
  end

  local ttl = redis.call("TTL", KEYS[1])

  return {count, ttl}
`;

export async function rateLimit(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await redis.eval(
      RATE_LIMIT_SCRIPT,
      1,
      KEY,
      WINDOW_SECONDS
    ) as [number, number];

    const [count, ttl] = result;

    res.setHeader("RateLimit-Limit", LIMIT);

    res.setHeader(
      "RateLimit-Remaining",
      Math.max(0, LIMIT - count)
    );

    res.setHeader(
      "RateLimit-Reset",
      Math.max(0, ttl)
    );

    if (count > LIMIT) {
      res.setHeader(
        "Retry-After",
        Math.max(1, ttl)
      );

      res.status(429).json({
        error: "Too many requests"
      });

      return;
    }
  } catch (error) {
    console.error(
      "Rate limiter unavailable:",
      error
    );

    // Fail open to preserve event ingestion
    // during temporary Redis outages.
  }

  next();
}
