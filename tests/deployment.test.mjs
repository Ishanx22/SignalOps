import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const BASE =
  process.env.TEST_BASE_URL ||
  "http://localhost:3001";

assert.ok(process.env.API_KEY, "API_KEY is required");

const headers = {
  "Content-Type": "application/json",
  "x-api-key": process.env.API_KEY
};

async function request(path, options = {}) {
  return fetch(`${BASE}${path}`, {
    ...options,
    signal: AbortSignal.timeout(10000)
  });
}

const ready = await request("/health/ready");
assert.equal(ready.status, 200);
console.log("PASS: Infrastructure readiness");

const dashboard = await request("/dashboard/");
assert.equal(dashboard.status, 200);
console.log("PASS: Dashboard accessible");

const unauthorized = await request("/metrics");
assert.equal(unauthorized.status, 401);
console.log("PASS: Authentication enforced");

const payload = {
  idempotencyKey: randomUUID(),
  eventType: "payment.completed",
  source: "docker-smoke-test",
  payload: {
    paymentId: randomUUID(),
    amount: 15000,
    currency: "INR"
  }
};

const response = await request("/events", {
  method: "POST",
  headers,
  body: JSON.stringify(payload)
});

assert.equal(response.status, 202);

const accepted = await response.json();
const id = accepted.event.id;

console.log("PASS: Event ingestion");

let event;

for (let i = 0; i < 40; i++) {
  const result = await request(`/events/${id}`, {
    headers
  });

  assert.equal(result.status, 200);

  event = (await result.json()).event;

  if (event.status === "completed") break;

  assert.notEqual(event.status, "dead_letter");

  await new Promise(r => setTimeout(r, 250));
}

assert.equal(event?.status, "completed");
assert.equal(event.attempts, 1);
assert.equal(event.result.data.status, "recorded");
assert.equal(event.result.data.currency, "INR");

console.log("PASS: Background processing");

const duplicate = await request("/events", {
  method: "POST",
  headers,
  body: JSON.stringify(payload)
});

assert.equal(duplicate.status, 200);

const duplicateData = await duplicate.json();

assert.equal(duplicateData.duplicate, true);
assert.equal(duplicateData.event.id, id);

console.log("PASS: Idempotency");

const metrics = await request("/metrics", {
  headers
});

assert.equal(metrics.status, 200);

const data = await metrics.json();

assert.ok(data.events.completed >= 1);

console.log("PASS: Monitoring metrics");

console.log("\nALL DEPLOYMENT TESTS PASSED");
