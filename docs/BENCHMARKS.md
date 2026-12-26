# SignalOps Performance Benchmarks

## Environment

- Local Apple MacBook Air M4, 16 GB RAM
- Node.js 22
- PostgreSQL 16
- Redis 7
- 150 unique events per run
- Client concurrency: 25
- Worker concurrency: 5
- Authentication and rate limiting enabled

## Results

| Metric | Baseline | Optimized |
|---|---:|---:|
| Publisher polling interval | 1000 ms | 100 ms |
| Events accepted | 150 | 150 |
| Events completed | 150 | 150 |
| API ingestion rate | 1014/s | 1046/s |
| API P50 latency | 12.76 ms | 12.87 ms |
| API P95 latency | 48.46 ms | 46.21 ms |
| API P99 latency | 50.99 ms | 49.05 ms |
| Processing P50 | 736.71 ms | 364.51 ms |
| Processing P95 | 976.99 ms | 625.12 ms |
| Processing P99 | 994.90 ms | 649.21 ms |
| Processing rate | 128/s | 129/s |
| Processing success | 100% | 100% |

## Benchmark identifiers

Baseline:
635083be-1220-4f8d-866e-86eca88da4eb

Optimized:
58f6bd1b-d041-4766-b59e-a10c334a8448

## Optimization

Reduced idle publisher polling from 1000 ms to 100 ms.

Observed median processing latency reduction: 50.5%.
Observed P95 processing latency reduction: 36.0%.

## Trade-offs and limitations

- Increased idle database polling frequency.
- Single local benchmark run per configuration.
- Short-burst ingestion rate, not sustained capacity.
- Completion detection uses 500 ms polling.
- Results depend on workload and hardware.
- Not a production scalability guarantee.

## Reproduce

Run the API, publisher, worker, PostgreSQL and Redis.

Execute:

node benchmarks/ingestion.mjs
