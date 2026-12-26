import { env } from "../config/env.js";
import { pool } from "../config/database.js";
import { eventQueue } from "../queues/event.queue.js";
import { deadLetterQueue } from "../queues/dead-letter.queue.js";
import { publishNextDeadLetter } from "../services/dead-letter.publisher.js";

interface OutboxRecord {
  id: string;
  event_id: string;
  max_attempts: number;
}

let running = true;

async function publishNextEvent(): Promise<boolean> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query<OutboxRecord>(
      `SELECT o.id, o.event_id, e.max_attempts
       FROM event_outbox o
       JOIN events e ON e.id = o.event_id
       WHERE o.published_at IS NULL
       ORDER BY o.created_at
       LIMIT 1
       FOR UPDATE OF o SKIP LOCKED`
    );

    const record = result.rows[0];

    if (!record) {
      await client.query("COMMIT");
      return false;
    }

    try {
      await eventQueue.add(
        "process-event",
        { eventId: record.event_id },
        {
          jobId: record.event_id,
          attempts: record.max_attempts
        }
      );
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : String(error);

      await client.query(
        `UPDATE event_outbox
         SET publish_attempts = publish_attempts + 1,
             last_error = $2
         WHERE id = $1`,
        [record.id, message]
      );

      await client.query("COMMIT");

      console.error("Publication failed:", message);
      return false;
    }

    await client.query(
      `UPDATE event_outbox
       SET published_at = NOW(),
           publish_attempts = publish_attempts + 1,
           last_error = NULL
       WHERE id = $1`,
      [record.id]
    );

    await client.query(
      `UPDATE events
       SET status = 'queued',
           updated_at = NOW()
       WHERE id = $1
         AND status = 'pending'`,
      [record.event_id]
    );

    await client.query("COMMIT");

    console.log("Published event:", record.event_id);

    return true;

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;

  } finally {
    client.release();
  }
}

async function main(): Promise<void> {
  console.log("SignalOps outbox publisher started");

  eventQueue.on("error", (error) => {
    console.error("Queue error:", error.message);
  });

  deadLetterQueue.on("error", (error) => {
    console.error("DLQ error:", error.message);
  });

  while (running) {
    try {
      const published = await publishNextEvent();
      const deadLetterPublished = await publishNextDeadLetter();

      if (!published && !deadLetterPublished) {
        await new Promise(resolve => setTimeout(resolve, env.OUTBOX_POLL_INTERVAL_MS));
      }
    } catch (error) {
      console.error("Publisher error:", error);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  await eventQueue.close();
  await deadLetterQueue.close();
  await pool.end();

  console.log("Outbox publisher stopped");
}

process.on("SIGINT", () => {
  running = false;
});

process.on("SIGTERM", () => {
  running = false;
});

main().catch(error => {
  console.error("Fatal publisher error:", error);
  process.exit(1);
});
