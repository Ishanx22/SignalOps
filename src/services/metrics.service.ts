import { pool } from "../config/database.js";
import { checkRedis } from "../config/redis.js";

export async function getMetrics() {
  const [
    summary,
    latency,
    backlog,
    recent,
    redisHealthy
  ] = await Promise.all([
    pool.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (
          WHERE status = 'completed'
        )::int AS completed,
        COUNT(*) FILTER (
          WHERE status = 'pending'
        )::int AS pending,
        COUNT(*) FILTER (
          WHERE status = 'queued'
        )::int AS queued,
        COUNT(*) FILTER (
          WHERE status = 'processing'
        )::int AS processing,
        COUNT(*) FILTER (
          WHERE status = 'failed'
        )::int AS failed,
        COUNT(*) FILTER (
          WHERE status = 'dead_letter'
        )::int AS dead_letter
      FROM events
    `),

    pool.query(`
      SELECT
        ROUND(AVG(
          EXTRACT(EPOCH FROM
            (processed_at - created_at)
          ) * 1000
        ), 2)::float AS average_ms,

        percentile_cont(0.95)
        WITHIN GROUP (
          ORDER BY EXTRACT(EPOCH FROM
            (processed_at - created_at)
          ) * 1000
        )::float AS p95_ms

      FROM events
      WHERE status = 'completed'
    `),

    pool.query(`
      SELECT
        (
          SELECT COUNT(*)::int
          FROM event_outbox
          WHERE published_at IS NULL
        ) AS unpublished_events,
        (
          SELECT COUNT(*)::int
          FROM dead_letter_outbox
          WHERE published_at IS NULL
        ) AS unpublished_dead_letters
    `),

    pool.query(`
      SELECT
        id,
        event_type,
        source,
        status,
        attempts,
        created_at,
        processed_at
      FROM events
      ORDER BY created_at DESC
      LIMIT 20
    `),

    checkRedis()
  ]);

  const counts = summary.rows[0];

  const terminal =
    counts.completed + counts.dead_letter;

  return {
    timestamp: new Date().toISOString(),

    infrastructure: {
      postgres: "connected",
      redis: redisHealthy
        ? "connected"
        : "disconnected"
    },

    events: {
      ...counts,
      successRate: terminal > 0
        ? Number(
            (counts.completed / terminal * 100)
              .toFixed(2)
          )
        : null
    },

    latency: latency.rows[0],
    backlog: backlog.rows[0],
    recentEvents: recent.rows
  };
}
