import { redisConnectionOptions } from "../config/redis.connection.js";
import { Worker, UnrecoverableError } from "bullmq";
import { pool } from "../config/database.js";
import { env } from "../config/env.js";
import {
  EVENT_QUEUE_NAME,
  eventQueue,
  type EventJobData
} from "../queues/event.queue.js";
import {
  processEvent
} from "../services/event.processor.js";

const worker = new Worker<EventJobData>(
  EVENT_QUEUE_NAME,

  async (job) => {
    const { eventId } = job.data;
    const client = await pool.connect();

    let committed = false;

    try {
      await client.query("BEGIN");

      const response = await client.query(
        `SELECT * FROM events
         WHERE id = $1
         FOR UPDATE`,
        [eventId]
      );

      const event = response.rows[0];

      if (!event) {
        throw new UnrecoverableError("Event not found");
      }

      if (event.status === "completed") {
        await client.query("COMMIT");
        committed = true;
        return event.result;
      }

      if (event.status === "dead_letter") {
        throw new UnrecoverableError(
          event.error_message ?? "Event already terminal"
        );
      }

      const attempt = event.attempts + 1;

      console.log(
        `Processing ${eventId}, attempt ${attempt}`
      );

      await client.query(
        `UPDATE events
         SET status = 'processing',
             attempts = $2,
             updated_at = NOW()
         WHERE id = $1`,
        [eventId, attempt]
      );

      let result: ReturnType<typeof processEvent>;

      try {
        result = processEvent(event, attempt);

      } catch (error) {
        const message = error instanceof Error
          ? error.message
          : String(error);

        const terminal =
          error instanceof UnrecoverableError ||
          attempt >= event.max_attempts ||
          job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

        await client.query(
          `UPDATE events
           SET status = $2,
               error_message = $3,
               updated_at = NOW()
           WHERE id = $1`,
          [
            eventId,
            terminal ? "dead_letter" : "failed",
            message
          ]
        );

        await client.query("COMMIT");
        committed = true;

        if (terminal) {
          throw new UnrecoverableError(message);
        }

        throw error;
      }

      await client.query(
        `UPDATE events
         SET status = 'completed',
             result = $2::jsonb,
             error_message = NULL,
             processed_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [eventId, JSON.stringify(result)]
      );

      await client.query("COMMIT");
      committed = true;

      console.log("Completed event:", eventId);

      return result;

    } catch (error) {
      if (!committed) {
        await client.query("ROLLBACK");
      }

      throw error;

    } finally {
      client.release();
    }
  },

  {
    connection: {
      ...redisConnectionOptions(),
      maxRetriesPerRequest: null
    },
    concurrency: 5,
    drainDelay: env.WORKER_DRAIN_DELAY_SECONDS
  }
);

worker.on("completed", (job) => {
  console.log("Job completed:", job.id);
});

worker.on("failed", async (job, error) => {
  if (!job) return;

  console.error(
    `Job ${job.id} failed:`,
    error.message
  );

  try {
    const state = await job.getState();

    if (state !== "failed") return;

    const response = await pool.query(
      `UPDATE events
       SET status = 'dead_letter',
           error_message = $2,
           updated_at = NOW()
       WHERE id = $1
         AND status <> 'completed'
       RETURNING attempts`,
      [job.data.eventId, error.message]
    );

    const event = response.rows[0];

    if (!event) return;

    console.log(
      "Terminal failure recorded:",
      job.data.eventId
    );

  } catch (dlqError) {
    console.error("Terminal failure recording failed:", dlqError);
  }
});

worker.on("error", (error) => {
  console.error("Worker error:", error.message);
});

eventQueue.on("error", (error) => {
  console.error("Queue error:", error.message);
});


let shuttingDown = false;

async function shutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log("Shutting down worker...");

  await worker.close();
  await eventQueue.close();
  await pool.end();

  console.log("Worker stopped");
}

process.on("SIGINT", () => {
  void shutdown().catch(console.error);
});

process.on("SIGTERM", () => {
  void shutdown().catch(console.error);
});

console.log("SignalOps event worker started");
