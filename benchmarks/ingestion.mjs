import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import pg from "pg";

const EVENT_COUNT = 150;
const CONCURRENCY = 25;
const runId = randomUUID();
const source = `benchmark-${runId}`;

assert.ok(process.env.API_KEY);

const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: Number(process.env.REDIS_PORT)
});

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL
});

const latencies = [];
const statuses = [];

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(p * sorted.length) - 1];
}

try {
  await redis.del("signalops:rate-limit:shared");

  const start = performance.now();

  for (let offset = 0;
       offset < EVENT_COUNT;
       offset += CONCURRENCY) {

    const size = Math.min(
      CONCURRENCY,
      EVENT_COUNT - offset
    );

    await Promise.all(
      Array.from({ length: size }, async (_, i) => {
        const requestStart = performance.now();

        const response = await fetch(
          "http://localhost:3000/events",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": process.env.API_KEY
            },
            body: JSON.stringify({
              idempotencyKey: `${runId}-${offset + i}`,
              eventType: "order.created",
              source,
              payload: {
                orderId: offset + i + 1,
                amount: 5000 + i
              }
            })
          }
        );

        await response.json();

        latencies.push(
          performance.now() - requestStart
        );

        statuses.push(response.status);
      })
    );
  }

  const ingestionDuration = performance.now() - start;
  const accepted = statuses.filter(s => s === 202).length;

  console.log("\nAPI INGESTION BENCHMARK\n");

  console.table({
    eventsSubmitted: EVENT_COUNT,
    concurrency: CONCURRENCY,
    accepted,
    failed: EVENT_COUNT - accepted,
    durationMs: Math.round(ingestionDuration),
    acceptedPerSecond: Math.round(
      accepted * 1000 / ingestionDuration
    ),
    p50Ms: percentile(latencies, 0.50).toFixed(2),
    p95Ms: percentile(latencies, 0.95).toFixed(2),
    p99Ms: percentile(latencies, 0.99).toFixed(2)
  });

  assert.equal(accepted, EVENT_COUNT);

  let completed = 0;

  for (let i = 0; i < 120; i++) {
    const result = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM events
       WHERE source = $1
         AND status = 'completed'`,
      [source]
    );

    completed = result.rows[0].count;

    if (completed === EVENT_COUNT) break;

    await new Promise(r => setTimeout(r, 500));
  }

  const processingDuration = performance.now() - start;

  const result = await pool.query(
    `SELECT
       EXTRACT(EPOCH FROM
         (processed_at - created_at)
       ) * 1000 AS latency
     FROM events
     WHERE source = $1
       AND status = 'completed'`,
    [source]
  );

  const processingLatencies = result.rows.map(
    r => Number(r.latency)
  );

  console.log("\nEND-TO-END PROCESSING BENCHMARK\n");

  console.table({
    completed,
    successRate: `${completed / EVENT_COUNT * 100}%`,
    totalDurationMs: Math.round(processingDuration),
    eventsPerSecond: Math.round(
      completed * 1000 / processingDuration
    ),
    p50Ms: percentile(processingLatencies, 0.50)?.toFixed(2),
    p95Ms: percentile(processingLatencies, 0.95)?.toFixed(2),
    p99Ms: percentile(processingLatencies, 0.99)?.toFixed(2)
  });

  assert.equal(completed, EVENT_COUNT);

  console.log("Benchmark ID:", runId);
  console.log("BENCHMARK PASSED");

} finally {
  await redis.del("signalops:rate-limit:shared");
  await redis.quit();
  await pool.end();
}
