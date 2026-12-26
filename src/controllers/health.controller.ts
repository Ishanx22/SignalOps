import type { Request, Response } from "express";
import { checkDatabase } from "../config/database.js";
import { checkRedis } from "../config/redis.js";

export function getHealth(req: Request, res: Response): void {
  res.status(200).json({
    service: "SignalOps",
    status: "healthy",
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
}

export async function getReadiness(
  req: Request,
  res: Response
): Promise<void> {
  const [database, redis] = await Promise.all([
    checkDatabase(),
    checkRedis()
  ]);

  const ready = database && redis;

  res.status(ready ? 200 : 503).json({
    service: "SignalOps",
    status: ready ? "ready" : "unavailable",
    dependencies: {
      postgres: database ? "connected" : "disconnected",
      redis: redis ? "connected" : "disconnected"
    },
    timestamp: new Date().toISOString()
  });
}
