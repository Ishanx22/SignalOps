import { env } from "./env.js";

export function redisConnectionOptions() {
  if (!env.REDIS_URL) {
    return {
      host: env.REDIS_HOST,
      port: env.REDIS_PORT
    };
  }

  const url = new URL(env.REDIS_URL);

  return {
    host: url.hostname,
    port: Number(url.port || 6379),

    ...(url.username
      ? { username: decodeURIComponent(url.username) }
      : {}),

    ...(url.password
      ? { password: decodeURIComponent(url.password) }
      : {}),

    ...(url.protocol === "rediss:"
      ? { tls: { servername: url.hostname } }
      : {})
  };
}
