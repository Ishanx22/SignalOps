import { Redis } from "ioredis";
import { redisConnectionOptions } from "./redis.connection.js";

export const redis = new Redis({
  ...redisConnectionOptions(),
  maxRetriesPerRequest: 1,
  connectTimeout: 5000,
  commandTimeout: 5000,
  lazyConnect: true
});

redis.on("error", (error) => {
  console.error("Redis error:", error.message);
});

export async function checkRedis(): Promise<boolean> {
  try {
    return (await redis.ping()) === "PONG";
  } catch {
    return false;
  }
}
