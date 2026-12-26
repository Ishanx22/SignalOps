import { z } from "zod";

export const createEventSchema = z.object({
  idempotencyKey: z.string().trim().min(1).max(255),
  eventType: z.string().trim().min(1).max(100),
  source: z.string().trim().min(1).max(100),
  payload: z.record(z.string(), z.unknown())
}).strict();

export type CreateEventInput =
  z.infer<typeof createEventSchema>;
