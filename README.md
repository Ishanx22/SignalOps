# SignalOps

### Fault-tolerant asynchronous event processing platform

[![CI](https://github.com/Ishanx22/SignalOps/actions/workflows/ci.yml/badge.svg)](https://github.com/Ishanx22/SignalOps/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

SignalOps is an asynchronous event ingestion and processing
platform designed to handle duplicate requests, transient
failures and message broker outages.

It decouples event acceptance from background processing
using a transactional outbox, Redis-backed job queues,
independent workers and durable dead-letter tracking.

## Live cloud deployment

**[Open the live SignalOps dashboard](https://signalops-azi6.onrender.com/dashboard/)**

The public dashboard provides read-only access to aggregate event
metrics, processing latency, infrastructure health, and outbox
backlogs. No API key is required.

> The demo uses free-tier hosting. The first request after
> inactivity may take 50 seconds or longer.

### Cloud infrastructure

| Component | Platform |
| --- | --- |
| API, outbox publisher, worker | Render (Docker) |
| Persistent event storage | Neon PostgreSQL |
| Asynchronous job queues | Upstash Redis |
| Automated integration and deployment tests | GitHub Actions |

### Verified cloud workload

A controlled synthetic workload of 100 events was submitted
to the deployed API and verified individually.

| Verification | Observed result |
| --- | ---: |
| Accepted events | 100/100 |
| Successfully processed | 95 |
| Intentional permanent failures | 5 |
| Unexpected outcomes | 0 |
| Unpublished event backlog | 0 |
| Unpublished dead-letter backlog | 0 |
| API access-control checks | 8/8 passed |

The dashboard contained 102 historical events after verification,
including two earlier deployment tests. Observed average processing
latency was 2.83 seconds, with P95 of 4.82 seconds.

The five failures were deliberately injected to demonstrate
dead-letter handling. These figures describe a synthetic workload,
not production reliability or sustained throughput.

### Reproduce the demonstration

Authorized deployment owners can generate the synthetic workload:

```bash
DEMO_ENV_FILE=.env.cloud.runtime node scripts/seed-demo.mjs --target=https://your-deployment.example.com --run-id=demo-v1 --confirm
```

The environment file must contain a valid API_KEY.
Never commit credentials to the repository.

The script submits 100 events in controlled batches and verifies
their expected terminal states. Reusing the same run identifier
and unchanged payloads allows the API to deduplicate submissions.

### Hosting constraints

The cloud demonstration runs the API, publisher, and worker
inside one container to accommodate free-tier hosting.
The local Docker Compose deployment supports separate services.

Free-tier quotas, instance suspension, and cold starts limit
availability. CPU and memory headroom have not been measured
on the hosted instance. This is an engineering demonstration,
not a production service with an availability SLA.

## Performance highlights

| Metric | Observed result |
|---|---:|
| Observed ingestion rate in local burst test | 1,046 events/sec |
| API response latency (P95) | 46.21 ms |
| Median processing latency | 364.51 ms |
| Median processing latency improvement | 50.5% |
| P95 processing latency improvement | 36.0% |
| Concurrent duplicate requests tested | 100 |
| Events completed in optimized benchmark | 150/150 |

Results were measured locally on an Apple Silicon Mac
using short bursts of 150 events. They do not represent
sustained production throughput.

See [benchmark methodology](docs/BENCHMARKS.md).

## System architecture

```mermaid
flowchart TD
    C[Client] --> A[Express REST API]
    A --> V[Authentication and Validation]
    V --> L[Redis Rate Limiter]
    L --> T[Database Transaction]
    T --> E[(Events Table)]
    T --> O[(Transactional Outbox)]
    O --> P[Outbox Publisher]
    P --> Q[Redis / BullMQ]
    Q --> W[Concurrent Workers]
    W --> H[Event Handlers]
    H --> E
    W --> R{Processing failed?}
    R -->|Retryable| Q
    R -->|Terminal failure| D[(Dead Letter Outbox)]
    D --> P
    P --> DLQ[Dead Letter Queue]
    E --> M[Metrics API]
    O --> M
    D --> M
    M --> UI[Monitoring Dashboard]
```

## Engineering features

- Transactional outbox for durable event acceptance.
- Asynchronous processing with independent publishers
  and concurrent workers.
- Idempotent ingestion with duplicate detection and
  conflicting-payload rejection.
- Exponential backoff and automatic retries.
- Durable dead-letter outbox and dead-letter queue.
- Atomic Redis-backed rate limiting.
- API key authentication and schema validation.
- Infrastructure health and readiness endpoints.
- Live operational dashboard.
- Multi-stage Docker builds and non-root application
  containers.
- Automated database initialization.
- GitHub Actions integration and deployment tests.

## Monitoring dashboard

The dashboard displays event distribution, processing
latency, infrastructure health, queue status, outbox
backlog and recent processing activity.

![SignalOps monitoring dashboard](docs/images/dashboard.png)

The screenshot includes historical benchmark events and
intentionally induced failures from reliability testing.

## Reliability verification

| Scenario | Observed behavior |
|---|---|
| Redis outage | Event accepted and persisted in PostgreSQL |
| Redis recovery | Pending event automatically published and processed |
| Transient processing failure | Retried until successful |
| Persistent processing failure | Moved to dead-letter state |
| Permanent processing failure | Terminated without unnecessary retries |
| Publisher downtime | Dead-letter publication recovered after restart |
| 100 concurrent duplicate requests | One event created |
| Conflicting idempotency key | HTTP 409 |
| Rate limit exceeded | HTTP 429 with Retry-After |

The system uses at-least-once publication semantics with
duplicate-safe processing rather than claiming
exactly-once distributed delivery.

## Technology stack

| Layer | Technology |
|---|---|
| Language | TypeScript |
| Runtime | Node.js 22 |
| API | Express |
| Database | PostgreSQL 16 |
| Message broker | Redis 7 |
| Job processing | BullMQ |
| Validation | Zod |
| Monitoring | HTML, CSS, JavaScript |
| Containerization | Docker and Docker Compose |
| CI | GitHub Actions |

## Quick start

Prerequisites: Docker with Docker Compose and OpenSSL.

```bash
git clone https://github.com/Ishanx22/SignalOps.git
cd SignalOps

cp .env.example .env

export API_KEY=$(openssl rand -hex 32)
sed -i.bak '/^API_KEY=/d' .env
printf 'API_KEY=%s\n' "$API_KEY" >> .env
rm -f .env.bak

docker compose -p signalops-deploy \
  -f compose.deploy.yml \
  up -d --build --wait
```

The API is available at `http://localhost:3001`.

Open the monitoring dashboard:

http://localhost:3001/dashboard/

Authenticate using the API key generated during setup.

## API reference

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /health | Service health |
| GET | /health/ready | Dependency readiness |
| POST | /events | Submit an event |
| GET | /events/:id | Retrieve event status |
| GET | /metrics | Operational metrics |
| GET | /dashboard/ | Monitoring dashboard |

Event and metrics endpoints require the `x-api-key`
request header.

### Submit an event

```bash
curl -X POST http://localhost:3001/events \
  -H "Content-Type: application/json" \
  -H "x-api-key: $API_KEY" \
  -d '{
    "idempotencyKey": "order-demo-001",
    "eventType": "order.created",
    "source": "demo",
    "payload": {
      "orderId": 1001,
      "amount": 15000
    }
  }'
```

Supported event types:

- `order.created`
- `payment.completed`
- `system.alert`

These handlers demonstrate event processing logic;
they do not execute real payments or external actions.

## Automated testing

The GitHub Actions workflow executes integration and
containerized deployment tests in independent jobs.

For a running containerized test environment:

```bash
npm ci
npm run test:deployment
```

For the local development environment with PostgreSQL,
Redis, API, publisher and worker running:

```bash
npm test
```

Tests cover authentication, event handlers, concurrency,
idempotency, rate limiting and deployment smoke checks.

## Project structure

```text
SignalOps/
├── src/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── queues/
│   ├── routes/
│   ├── schemas/
│   ├── services/
│   └── workers/
├── migrations/
├── tests/
├── benchmarks/
├── public/
├── docs/
├── .github/workflows/
├── Dockerfile
└── compose.deploy.yml
```

## Design trade-offs and limitations

- PostgreSQL is the durable source of truth.
- Redis outages do not prevent durable event acceptance.
- Rate limiting fails open during Redis outages.
- Dashboard metrics use periodic polling.
- Authentication uses a shared API key.
- Current migrations are reapplied idempotently.
- Additional reconciliation, distributed tracing,
  load testing and production security hardening
  would be required for a large-scale deployment.
- Docker Compose configuration is intended for
  local demonstration and testing.

## Author

Ishan Singla

[GitHub](https://github.com/Ishanx22)
