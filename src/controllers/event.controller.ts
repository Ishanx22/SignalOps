import type { Request, Response } from "express";
import { z } from "zod";
import { createEventSchema } from "../schemas/event.schema.js";
import {
  createEvent,
  getEventById,
  IdempotencyConflictError
} from "../services/event.service.js";

export async function submitEvent(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = createEventSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      details: parsed.error.issues
    });
    return;
  }

  try {
    const result = await createEvent(parsed.data);

    res.status(result.duplicate ? 200 : 202).json({
      message: result.duplicate
        ? "Event already exists"
        : "Event accepted for processing",
      duplicate: result.duplicate,
      event: result.event
    });

  } catch (error) {
    if (error instanceof IdempotencyConflictError) {
      res.status(409).json({
        error: error.message
      });
      return;
    }

    console.error("Event ingestion failed:", error);

    res.status(500).json({
      error: "Internal server error"
    });
  }
}

export async function fetchEvent(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = z.string().uuid().safeParse(req.params.id);

  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid event ID"
    });
    return;
  }

  try {
    const event = await getEventById(parsed.data);

    if (!event) {
      res.status(404).json({
        error: "Event not found"
      });
      return;
    }

    res.status(200).json({ event });

  } catch (error) {
    console.error("Event retrieval failed:", error);

    res.status(500).json({
      error: "Internal server error"
    });
  }
}
