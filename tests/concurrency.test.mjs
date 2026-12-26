import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const REQUEST_COUNT = 100;
const key = `concurrency-${randomUUID()}`;

const payload = {
  idempotencyKey: key,
  eventType: "order.created",
  source: "concurrency-test",
  payload: {
    orderId: 5001,
    amount: 9999
  }
};

const start = performance.now();

const results = await Promise.all(
  Array.from({ length: REQUEST_COUNT }, async () => {
    const response = await fetch(
      "http://localhost:3000/events",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": process.env.API_KEY
        },
        body: JSON.stringify(payload)
      }
    );

    return {
      status: response.status,
      body: await response.json()
    };
  })
);

const duration = performance.now() - start;

const accepted = results.filter(r => r.status === 202);
const duplicates = results.filter(r => r.status === 200);
const unexpected = results.filter(
  r => r.status !== 202 && r.status !== 200
);

const uniqueIds = new Set(
  results.map(r => r.body.event?.id).filter(Boolean)
);

console.table({
  totalRequests: REQUEST_COUNT,
  accepted: accepted.length,
  duplicates: duplicates.length,
  unexpected: unexpected.length,
  uniqueEventIds: uniqueIds.size,
  durationMs: Math.round(duration)
});

console.log("Idempotency key:", key);

assert.equal(accepted.length, 1);
assert.equal(duplicates.length, 99);
assert.equal(unexpected.length, 0);
assert.equal(uniqueIds.size, 1);

assert.ok(results.every(r => r.body.event?.id));
assert.ok(accepted.every(r => r.body.duplicate === false));
assert.ok(duplicates.every(r => r.body.duplicate === true));

console.log("CONCURRENCY TEST PASSED");
