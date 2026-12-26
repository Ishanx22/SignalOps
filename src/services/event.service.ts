import { pool } from "../config/database.js";
import type { CreateEventInput } from "../schemas/event.schema.js";

export class IdempotencyConflictError extends Error {
  constructor() {
    super("Idempotency key already used with different event data");
    this.name = "IdempotencyConflictError";
  }
}

export async function createEvent(input: CreateEventInput) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const inserted = await client.query(
      `INSERT INTO events
        (idempotency_key, event_type, source, payload)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING *`,
      [
        input.idempotencyKey,
        input.eventType,
        input.source,
        JSON.stringify(input.payload)
      ]
    );

    if (inserted.rowCount === 0) {
      const existing = await client.query(
        `SELECT *,
          (event_type = $2
           AND source = $3
           AND payload = $4::jsonb) AS matches
         FROM events
         WHERE idempotency_key = $1`,
        [
          input.idempotencyKey,
          input.eventType,
          input.source,
          JSON.stringify(input.payload)
        ]
      );

      const event = existing.rows[0];

      if (!event || !event.matches) {
        throw new IdempotencyConflictError();
      }

      const { matches, ...existingEvent } = event;

      await client.query("COMMIT");

      return {
        event: existingEvent,
        duplicate: true
      };
    }

    const event = inserted.rows[0];

    await client.query(
      `INSERT INTO event_outbox (event_id)
       VALUES ($1)`,
      [event.id]
    );

    await client.query("COMMIT");

    return {
      event,
      duplicate: false
    };

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;

  } finally {
    client.release();
  }
}

export async function getEventById(id: string) {
  const result = await pool.query(
    "SELECT * FROM events WHERE id = $1",
    [id]
  );

  return result.rows[0] ?? null;
}
