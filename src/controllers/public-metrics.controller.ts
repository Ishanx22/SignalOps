import type { Request, Response } from "express";
import { env } from "../config/env.js";
import { getMetrics } from "../services/metrics.service.js";

async function loadPublicMetrics() {
  const metrics = await getMetrics();

  return {
    timestamp: metrics.timestamp,
    infrastructure: metrics.infrastructure,
    events: metrics.events,
    latency: metrics.latency,
    backlog: metrics.backlog,
    recentEvents: []
  };
}

type PublicMetrics = Awaited<ReturnType<typeof loadPublicMetrics>>;

let cached: PublicMetrics | undefined;
let expiresAt = 0;
let inFlight: Promise<PublicMetrics> | undefined;

export async function fetchPublicMetrics(
  req: Request,
  res: Response
): Promise<void> {
  if (!env.PUBLIC_DEMO) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  try {
    if (!cached || Date.now() >= expiresAt) {
      if (!inFlight) {
        inFlight = loadPublicMetrics()
          .then(metrics => {
            cached = metrics;
            expiresAt = Date.now() + 30000;
            return metrics;
          })
          .finally(() => {
            inFlight = undefined;
          });
      }

      cached = await inFlight;
    }

    res.setHeader("Cache-Control", "public, max-age=30");
    res.status(200).json(cached);

  } catch {
    res.status(503).json({
      error: "Metrics temporarily unavailable"
    });
  }
}
