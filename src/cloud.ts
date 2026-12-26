import { spawn, type ChildProcess } from "node:child_process";

const services = [
  { name: "api", file: "dist/server.js" },
  { name: "publisher", file: "dist/workers/outbox.publisher.js" },
  { name: "worker", file: "dist/workers/event.worker.js" }
];

const children = new Map<string, ChildProcess>();

let shuttingDown = false;
let exitCode = 0;

function shutdown(code: number): void {
  if (shuttingDown) return;

  shuttingDown = true;
  exitCode = code;

  console.log("Stopping SignalOps cloud services...");

  for (const child of children.values()) {
    child.kill("SIGTERM");
  }

  if (children.size === 0) {
    process.exit(exitCode);
  }

  setTimeout(() => {
    for (const child of children.values()) {
      child.kill("SIGKILL");
    }

    process.exit(exitCode);
  }, 10000).unref();
}

for (const service of services) {
  const child = spawn(process.execPath, [service.file], {
    stdio: "inherit",
    env: process.env
  });

  children.set(service.name, child);

  console.log(`Started ${service.name}, PID: ${child.pid}`);

  child.on("error", () => {
    console.error(`${service.name} failed to start`);
    shutdown(1);
  });

  child.on("close", (code, signal) => {
    children.delete(service.name);

    console.log(
      `${service.name} exited: ${code ?? signal}`
    );

    if (!shuttingDown) {
      shutdown(1);
    }

    if (shuttingDown && children.size === 0) {
      process.exit(exitCode);
    }
  });
}

process.on("SIGTERM", () => shutdown(0));
process.on("SIGINT", () => shutdown(0));
