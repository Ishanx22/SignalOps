import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";

assert.ok(process.env.API_KEY);

const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: Number(process.env.REDIS_PORT)
});

try {
  await redis.del("signalops:rate-limit:shared");

  const payload = JSON.stringify({
    idempotencyKey: `rate-limit-${randomUUID()}`,
    eventType: "order.created",
    source: "rate-limit-test",
    payload: {
      orderId: 8001,
      amount: 5000
    }
  });

  const start = performance.now();

  const results = await Promise.all(
    Array.from({ length: 210 }, async () => {
      const response = await fetch(
        "http://localhost:3000/events",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": process.env.API_KEY
          },
          body: payload
        }
      );

      const body = await response.json();

      return {
        status: response.status,
        retryAfter: response.headers.get("retry-after"),
        eventId: body.event?.id
      };
    })
  );

  const accepted = results.filter(r => r.status === 202);
  const duplicates = results.filter(r => r.status === 200);
  const rejected = results.filter(r => r.status === 429);

  const uniqueIds = new Set(
    results.map(r => r.eventId).filter(Boolean)
  );

  console.table({
    totalRequests: results.length,
    accepted: accepted.length,
    duplicates: duplicates.length,
    rateLimited: rejected.length,
    uniqueEventIds: uniqueIds.size,
    durationMs: Math.round(performance.now() - start)
  });

  assert.equal(accepted.length, 1);
  assert.equal(duplicates.length, 199);
  assert.equal(rejected.length, 10);
  assert.equal(uniqueIds.size, 1);

  assert.ok(
    rejected.every(r => Number(r.retryAfter) > 0)
  );

  console.log("RATE LIMIT TEST PASSED");

} finally {
  await redis.del("signalops:rate-limit:shared");
  await redis.quit();
}
