import dotenv from "dotenv";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);

const target = args.find(a => a.startsWith("--target="));
const run = args.find(a => a.startsWith("--run-id="));

if (!target || !run || !args.includes("--confirm")) {
  console.error(
    "Usage: node scripts/seed-demo.mjs " +
    "--target=<deployment-url> --run-id=<unique-name> --confirm"
  );
  process.exit(1);
}

const url = new URL(target.slice("--target=".length));

if (
  url.protocol !== "https:" &&
  !(url.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(url.hostname))
) {
  throw new Error("Use HTTPS for remote deployments");
}

const base = url.origin;
const runId = run.slice("--run-id=".length);

assert.match(runId, /^[a-zA-Z0-9_-]{1,100}$/);

const config = dotenv.parse(
  readFileSync(process.env.DEMO_ENV_FILE ?? ".env.cloud.runtime")
);

const apiKey = process.env.API_KEY ?? config.API_KEY;

assert.match(apiKey ?? "", /^[a-fA-F0-9]{64}$/);

const headers = {
  "Content-Type": "application/json",
  "x-api-key": apiKey
};

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

const events = [];

function add(eventType, source, payload, expected) {
  events.push({
    expected,
    request: {
      idempotencyKey: `portfolio-demo-${runId}-${events.length}`,
      eventType,
      source,
      payload
    }
  });
}

// 40 orders
for (let i = 0; i < 40; i++) {
  add("order.created", "checkout-service", {
    orderId: 1001 + i,
    amount: 1500 + i * 500
  }, "completed");
}

// 30 payments
for (let i = 0; i < 30; i++) {
  add("payment.completed", "payment-service", {
    paymentId: `demo-payment-${runId}-${i}`,
    amount: 1500 + i * 500,
    currency: "INR"
  }, "completed");
}

// 25 system alerts
const services = [
  "checkout-service",
  "payment-service",
  "inventory-service",
  "notification-service",
  "gateway-service"
];

const severities = [
  "low", "medium", "high", "critical"
];

for (let i = 0; i < 25; i++) {
  add("system.alert", services[i % 5], {
    service: services[i % 5],
    severity: severities[i % 4],
    message: `Synthetic monitoring alert ${i + 1}`
  }, "completed");
}

// 5 deliberately invalid events
add("order.created", "checkout-service", {
  orderId: -1,
  amount: 500
}, "dead_letter");

add("order.created", "checkout-service", {
  orderId: 2001,
  amount: -500
}, "dead_letter");

add("payment.completed", "payment-service", {
  paymentId: "",
  amount: 500,
  currency: "INR"
}, "dead_letter");

add("payment.completed", "payment-service", {
  paymentId: "invalid-currency",
  amount: 500,
  currency: "INVALID"
}, "dead_letter");

add("system.alert", "gateway-service", {
  service: "gateway-service",
  severity: "unknown",
  message: "Invalid severity test"
}, "dead_letter");

const accepted = [];

console.log("Demo run:", runId);
console.log("Submitting", events.length, "events");

for (let i = 0; i < events.length; i += 5) {
  const batch = events.slice(i, i + 5);

  const results = await Promise.allSettled(
    batch.map(async event => {
      const response = await fetch(`${base}/events`, {
        method: "POST",
        headers,
        body: JSON.stringify(event.request),
        signal: AbortSignal.timeout(30000)
      });

      const body = await response.json();

      assert.ok([200, 202].includes(response.status),
        `Unexpected HTTP status: ${response.status}`);

      const id = body.event?.id
        ?? body.data?.id
        ?? body.id;

      assert.ok(id);

      return { id, expected: event.expected };
    })
  );

  for (const result of results) {
    if (result.status === "fulfilled") {
      accepted.push(result.value);
    } else {
      console.error("Submission failed:", result.reason.message);
    }
  }

  console.log(`Accepted: ${accepted.length}/${events.length}`);
  await sleep(1000);
}

console.log("Waiting for background processing...");

// Separate ingestion and verification rate-limit windows.
await sleep(65000);

let completed = 0;
let deadLetter = 0;
let unexpected = 0;

for (let i = 0; i < accepted.length; i += 5) {
  const batch = accepted.slice(i, i + 5);

  await Promise.all(batch.map(async event => {
    const response = await fetch(
      `${base}/events/${event.id}`,
      {
        headers,
        signal: AbortSignal.timeout(15000)
      }
    );

    assert.equal(response.status, 200);

    const body = await response.json();
    const record = body.event ?? body.data ?? body;

    if (record.status === "completed") completed++;
    if (record.status === "dead_letter") deadLetter++;

    if (record.status !== event.expected) {
      unexpected++;
      console.log("Unexpected:", event.id, record.status);
    }
  }));

  await sleep(500);
}

console.table({
  submitted: events.length,
  accepted: accepted.length,
  completed,
  deadLetter,
  unexpected
});

assert.equal(accepted.length, 100);
assert.equal(completed, 95);
assert.equal(deadLetter, 5);
assert.equal(unexpected, 0);

console.log("PASS: DEMO DATASET VERIFIED");
