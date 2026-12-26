import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum([
    "development",
    "test",
    "production"
  ]).default("development"),

  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  DATABASE_URL: z.string().url(),

  API_KEY: z.string().regex(/^[a-f0-9]{64}$/),

  PUBLIC_DEMO: z.enum(["true", "false"])
    .default("false")
    .transform(value => value === "true"),

  REDIS_URL: z.string().url().refine(
    value => /^rediss?:\/\//.test(value),
    "Expected a Redis connection URL"
  ).optional(),

  REDIS_HOST: z.string().min(1).default("127.0.0.1"),

  REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),

  OUTBOX_POLL_INTERVAL_MS: z.coerce.number()
    .int().min(100).max(60000).default(100),

  WORKER_DRAIN_DELAY_SECONDS: z.coerce.number()
    .int().min(1).max(60).default(5)
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error(
    "Invalid environment configuration:",
    result.error.issues.map(issue => ({
      field: issue.path.join("."),
      message: issue.message
    }))
  );

  process.exit(1);
}

export const env = result.data;
