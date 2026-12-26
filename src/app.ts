import { fileURLToPath } from "node:url";
import metricsRoutes from "./routes/metrics.routes.js";
import express from "express";
import healthRoutes from "./routes/health.routes.js";
import eventRoutes from "./routes/event.routes.js";

const app = express();

app.disable("x-powered-by");
app.use(express.json());

app.use("/health", healthRoutes);
app.use("/events", eventRoutes);

app.use("/metrics", metricsRoutes);

const publicDirectory = fileURLToPath(
  new URL("../public", import.meta.url)
);

app.use("/dashboard", express.static(publicDirectory));

export default app;
