import { redisConnectionOptions } from "../config/redis.connection.js";
import { Queue } from "bullmq";
import { env } from "../config/env.js";

export interface DeadLetterJobData {
  eventId: string;
  originalJobId: string;
  error: string;
  attempts: number;
  failedAt: string;
}

export const DEAD_LETTER_QUEUE_NAME =
  "signalops-dead-letter";

export const deadLetterQueue =
  new Queue<DeadLetterJobData>(
    DEAD_LETTER_QUEUE_NAME,
    {
      connection: {
        ...redisConnectionOptions(),
        maxRetriesPerRequest: 1
      },
      defaultJobOptions: {
        removeOnComplete: false,
        removeOnFail: false
      }
    }
  );
