import { z } from "zod";
import { UnrecoverableError } from "bullmq";

const orderSchema = z.object({
  orderId: z.number().int().positive(),
  amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
});

const paymentSchema = z.object({
  paymentId: z.string().min(1),
  amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  currency: z.string().regex(/^[A-Z]{3}$/)
});

const alertSchema = z.object({
  service: z.string().min(1),
  severity: z.enum(["low", "medium", "high", "critical"]),
  message: z.string().min(1)
});

function validate<T>(
  schema: z.ZodType<T>,
  payload: unknown
): T {
  const result = schema.safeParse(payload);

  if (!result.success) {
    throw new UnrecoverableError(
      `Invalid event payload: ${result.error.message}`
    );
  }

  return result.data;
}

export function handleOrder(payload: unknown) {
  const order = validate(orderSchema, payload);

  return {
    orderId: order.orderId,
    amount: order.amount,
    category: order.amount >= 10000
      ? "high_value"
      : "standard"
  };
}

export function handlePayment(payload: unknown) {
  const payment = validate(paymentSchema, payload);

  return {
    paymentId: payment.paymentId,
    amount: payment.amount,
    currency: payment.currency,
    status: "recorded"
  };
}

export function handleAlert(payload: unknown) {
  const alert = validate(alertSchema, payload);

  const priorities = {
    critical: "P1",
    high: "P2",
    medium: "P3",
    low: "P4"
  } as const;

  return {
    service: alert.service,
    severity: alert.severity,
    message: alert.message,
    priority: priorities[alert.severity],
    requiresEscalation:
      alert.severity === "critical" ||
      alert.severity === "high"
  };
}
