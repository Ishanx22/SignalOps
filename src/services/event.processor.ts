import { UnrecoverableError } from "bullmq";
import { env } from "../config/env.js";

import {
  handleOrder,
  handlePayment,
  handleAlert
} from "./handlers/event.handlers.js";

export interface ProcessableEvent {
  id: string;
  event_type: string;
  source: string;
  payload: Record<string, unknown>;
}

type EventHandler = (
  payload: unknown
) => Record<string, unknown>;

const handlers = new Map<string, EventHandler>([
  ["order.created", handleOrder],
  ["payment.completed", handlePayment],
  ["system.alert", handleAlert]
]);

export function processEvent(
  event: ProcessableEvent,
  attempt: number
) {
  let result: Record<string, unknown>;

  if (
    env.NODE_ENV !== "production" &&
    event.event_type.startsWith("test.")
  ) {
    if (
      event.event_type === "test.transient" &&
      attempt <= 2
    ) {
      throw new Error(
        "Simulated temporary service failure"
      );
    }

    if (event.event_type === "test.persistent") {
      throw new Error(
        "Simulated persistent service failure"
      );
    }

    if (event.event_type === "test.permanent") {
      throw new UnrecoverableError(
        "Simulated non-retryable failure"
      );
    }

    if (event.event_type !== "test.transient") {
      throw new UnrecoverableError(
        "Unsupported test event type"
      );
    }

    result = {
      test: true,
      recoveredAfterAttempts: attempt
    };
  } else {
    const handler = handlers.get(event.event_type);

    if (!handler) {
      throw new UnrecoverableError(
        `Unsupported event type: ${event.event_type}`
      );
    }

    result = handler(event.payload);
  }

  return {
    eventId: event.id,
    eventType: event.event_type,
    source: event.source,
    processedAt: new Date().toISOString(),
    outcome: "success",
    data: result
  };
}
