import { pool } from "../config/database.js";
import { deadLetterQueue } from "../queues/dead-letter.queue.js";

interface DeadLetterRecord {
  event_id: string;
  error_message: string;
  attempts: number;
  failed_at: Date;
}

export async function publishNextDeadLetter(): Promise<boolean> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const response = await client.query<DeadLetterRecord>(
      `SELECT event_id, error_message, attempts, failed_at
       FROM dead_letter_outbox
       WHERE published_at IS NULL
       ORDER BY failed_at
       LIMIT 1
       FOR UPDATE SKIP LOCKED`
    );

    const record = response.rows[0];

    if (!record) {
      await client.query("COMMIT");
      return false;
    }

    try {
      await deadLetterQueue.add(
        "dead-letter-event",
        {
          eventId: record.event_id,
          originalJobId: record.event_id,
          error: record.error_message,
          attempts: record.attempts,
          failedAt: record.failed_at.toISOString()
        },
        {
          jobId: record.event_id
        }
      );
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : String(error);

      await client.query(
        `UPDATE dead_letter_outbox
         SET publish_attempts = publish_attempts + 1,
             last_error = $2
         WHERE event_id = $1`,
        [record.event_id, message]
      );

      await client.query("COMMIT");
      console.error("DLQ publication failed:", message);
      return false;
    }

    await client.query(
      `UPDATE dead_letter_outbox
       SET published_at = NOW(),
           publish_attempts = publish_attempts + 1,
           last_error = NULL
       WHERE event_id = $1`,
      [record.event_id]
    );

    await client.query("COMMIT");

    console.log("Published dead letter:", record.event_id);
    return true;

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
