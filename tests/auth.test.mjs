import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const baseURL = "http://localhost:3000";

assert.ok(process.env.API_KEY, "API_KEY missing");

const payload = JSON.stringify({
  idempotencyKey: `auth-${randomUUID()}`,
  eventType: "order.created",
  source: "auth-test",
  payload: {
    orderId: 7001,
    amount: 5000
  }
});

const cases = [
  {
    name: "Missing API key",
    headers: {},
    expected: 401
  },
  {
    name: "Incorrect API key",
    headers: { "x-api-key": "0".repeat(64) },
    expected: 401
  },
  {
    name: "Valid API key",
    headers: {
      "x-api-key": process.env.API_KEY
    },
    expected: 202
  }
];

const results = [];

for (const test of cases) {
  const response = await fetch(
    `${baseURL}/events`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...test.headers
      },
      body: payload
    }
  );

  assert.equal(
    response.status,
    test.expected,
    test.name
  );

  results.push({
    test: test.name,
    expected: test.expected,
    actual: response.status,
    result: "PASS"
  });
}

const health = await fetch(`${baseURL}/health`);

assert.equal(health.status, 200);

results.push({
  test: "Public health endpoint",
  expected: 200,
  actual: health.status,
  result: "PASS"
});

console.table(results);
console.log("ALL AUTHENTICATION TESTS PASSED");
