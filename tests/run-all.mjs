import "dotenv/config";
import { spawnSync } from "node:child_process";
import { Redis } from "ioredis";
import assert from "node:assert/strict";

const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: Number(process.env.REDIS_PORT),
  maxRetriesPerRequest: 1
});

const tests = [
  "auth.test.mjs",
  "handlers.test.mjs",
  "concurrency.test.mjs",
  "rate-limit.test.mjs"
];

const results = [];
const start = performance.now();

try {
  const health = await fetch(
    "http://localhost:3000/health/ready"
  );

  assert.equal(health.status, 200);

  for (const test of tests) {
    await redis.del("signalops:rate-limit:shared");

    console.log(`\nRunning ${test}\n`);

    const testStart = performance.now();

    const result = spawnSync(
      process.execPath,
      [`tests/${test}`],
      {
        stdio: "inherit",
        timeout: 60000
      }
    );

    results.push({
      suite: test,
      result: result.status === 0 ? "PASS" : "FAIL",
      durationMs: Math.round(
        performance.now() - testStart
      )
    });
  }

  console.log("\nFINAL TEST REPORT\n");
  console.table(results);

  const passed = results.filter(
    r => r.result === "PASS"
  ).length;

  console.log(`Passed: ${passed}/${tests.length}`);
  console.log(
    `Total duration: ${Math.round(performance.now() - start)} ms`
  );

  if (passed !== tests.length) {
    process.exitCode = 1;
  }

} finally {
  await redis.del("signalops:rate-limit:shared");
  await redis.quit();
}
