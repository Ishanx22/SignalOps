import type { Request, Response } from "express";
import { getMetrics } from "../services/metrics.service.js";

export async function fetchMetrics(
  req: Request,
  res: Response
): Promise<void> {

  try {
    const metrics = await getMetrics();

    res.setHeader("Cache-Control", "no-store");

    res.status(200).json(metrics);

  } catch (error) {

    console.error("Metrics retrieval failed:", error);

    res.status(503).json({
      error: "Metrics temporarily unavailable"
    });
  }
}
