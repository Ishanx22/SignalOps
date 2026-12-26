import { redisConnectionOptions } from "../config/redis.connection.js";
import { Queue } from "bullmq";
import { env } from "../config/env.js";

export interface EventJobData {
  eventId: string;
}

export const EVENT_QUEUE_NAME = "signalops-events";

export const eventQueue = new Queue<EventJobData>(
  EVENT_QUEUE_NAME,
  {
    connection: {
      ...redisConnectionOptions(),
      maxRetriesPerRequest: 1
    },
    defaultJobOptions: {
      attempts: 5,
      backoff: {
        type: "exponential",
        delay: 1000
      },
      removeOnComplete: false,
      removeOnFail: false
    }
  }
);
