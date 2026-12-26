import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const baseURL = "http://localhost:3000";
const runId = randomUUID();

const cases = [
  {
    name: "High-value order",
    eventType: "order.created",
    payload: { orderId: 6001, amount: 25000 },
    expectedStatus: "completed",
    expectedData: { category: "high_value" }
  },
  {
    name: "Payment normalization",
    eventType: "payment.completed",
    payload: {
      paymentId: "PAY-6001",
      amount: 7500,
      currency: "INR"
    },
    expectedStatus: "completed",
    expectedData: {
      currency: "INR",
      status: "recorded"
    }
  },
  {
    name: "Critical system alert",
    eventType: "system.alert",
    payload: {
      service: "checkout-api",
      severity: "critical",
      message: "Service unavailable"
    },
    expectedStatus: "completed",
    expectedData: {
      priority: "P1",
      requiresEscalation: true
    }
  },
  {
    name: "Invalid order amount",
    eventType: "order.created",
    payload: { orderId: 6002, amount: -500 },
    expectedStatus: "dead_letter"
  },
  {
    name: "Unsupported event type",
    eventType: "unknown.event",
    payload: {},
    expectedStatus: "dead_letter"
  }
];

async function waitForResult(id) {
  for (let i = 0; i < 60; i++) {
    const response = await fetch(
      `${baseURL}/events/${id}`,
      {
        headers: {
          "x-api-key": process.env.API_KEY
        }
      }
    );

    assert.equal(response.status, 200);

    const { event } = await response.json();

    if (
      event.status === "completed" ||
      event.status === "dead_letter"
    ) {
      return event;
    }

    await new Promise(
      resolve => setTimeout(resolve, 500)
    );
  }

  throw new Error(`Processing timeout: ${id}`);
}

const results = await Promise.all(
  cases.map(async (test, index) => {
    const response = await fetch(
      `${baseURL}/events`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": process.env.API_KEY
        },
        body: JSON.stringify({
          idempotencyKey: `handler-${runId}-${index}`,
          eventType: test.eventType,
          source: "handler-test",
          payload: test.payload
        })
      }
    );

    assert.equal(response.status, 202);

    const body = await response.json();
    const event = await waitForResult(body.event.id);

    assert.equal(
      event.status,
      test.expectedStatus,
      test.name
    );

    assert.equal(event.attempts, 1);

    if (test.expectedData) {
      for (const [key, value] of
        Object.entries(test.expectedData)) {
        assert.equal(event.result.data[key], value);
      }
    }

    return {
      test: test.name,
      status: event.status,
      attempts: event.attempts,
      result: "PASS"
    };
  })
);

console.table(results);
console.log("ALL HANDLER TESTS PASSED");
