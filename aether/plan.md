## Build out Analytics API

Implements the `analytics-api` component per its declared architecture spec (docs/architecture/overview.md → Analytics API section, in the root/workspace project) and the System Intent (live IoT telemetry analytics). This plan builds it into the `new-test2` repo, which currently has no architecture model of its own — the component is declared there as part of this plan (mirroring the already-approved canvas spec, not changing it).

**Contracts to satisfy** (already declared on the shared canvas — no new structure needed there):
- Inbound: `analytics-api ← telemetry-generator` over HTTP, consuming the generator's `/stream` SSE of `Reading` events `{id, deviceId, siteId, metric, value, unit, ts}`.
- Outbound: `dashboard ← analytics-api` over HTTPS — REST (`GET /api/kpis`, `/api/timeseries`, `/api/devices`, `/api/anomalies`, `/healthz`) plus `GET /api/stream` SSE.
- Domain rules: Ring Buffer retains 60 min, no persistence; Buckets are 10s/1m/5m avg/min/max/p95/count by metric (optionally device/site); Device Health = online(<5s)/stale(<30s)/offline from last-seen age; Anomaly = |z| ≥ k std devs (default k=3) over a rolling per-device+metric window; `stale:true` set on every response when the generator connection is down, without ever dropping responses (serve last-known ring-buffer data).
- Config: `GENERATOR_URL`, `RING_WINDOW_MS` (default 3600000), `ANOMALY_K` (default 3), `PORT`.
- Tech: Node.js, TypeScript, Express (REST + SSE), Vitest.

**Global rules to honor:** function length ≤25 lines, max nesting 3, ≥80% coverage, camelCase/PascalCase naming, Vitest for backend, mock external dependencies in tests (mock the generator's SSE stream), include integration tests, plan-first (this plan).

### Tasks
1. Scaffold TS/Node project: package.json, tsconfig, Vitest config, Express app skeleton, env-based config loader for GENERATOR_URL/RING_WINDOW_MS/ANOMALY_K/PORT with sane defaults.
2. Ring Buffer store: in-memory structure holding Readings for the last RING_WINDOW_MS, with eviction; unit tests for insert/evict/window boundaries.
3. Generator ingestion client: SSE client subscribing to `${GENERATOR_URL}/stream`, reconnect/backoff on disconnect, tracks connection-down state; feeds Ring Buffer.
4. Device Health module: derive online/stale/offline per device from last-seen age of ring-buffer readings.
5. Bucket aggregation engine: compute 10s/1m/5m buckets (avg/min/max/p95/count) by metric, optional device/site filter, over ring-buffer contents.
6. Anomaly detector: rolling per-device+metric mean/stddev, flags readings with |z| ≥ ANOMALY_K, keeps a recent-anomalies list.
7. Stale-flag plumbing: central "is generator connection down" state; every REST/SSE response includes `stale` derived from it; never blocks/drops responses when down.
8. REST endpoints: `/api/kpis`, `/api/timeseries` (query: metric, bucket, device?, site?), `/api/devices`, `/api/anomalies`, `/healthz`.
9. SSE endpoint `/api/stream`: pushes KPI/health/anomaly updates to subscribed dashboards as ring buffer/anomalies change.
10. Test suite: unit tests per module (ring buffer, buckets, anomaly detector, device health) plus integration tests hitting the REST/SSE endpoints with the generator SSE client mocked (per `mock_external`), targeting ≥80% coverage.
11. Verification: run `npm test`/`vitest run` and fix until green; confirm build/typecheck passes.

### Verification
After implementation, run the Vitest suite (and `tsc --noEmit` if configured) inside the built forest, and report actual pass/fail output — not a claim.