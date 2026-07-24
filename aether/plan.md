## Execute: Analytics API build-out (`analytics-api`, member `new-test2`)

The component is already declared on `new-test2`'s canvas; I am rooted at `new-test1`, so the validator cannot see it from here — it is re-declared with `type: backend` and `member: new-test2` purely so this plan routes to the right repo, not as an architecture change.

I have the plan and the contracts but no mutating tools this turn. Approving this grants `write_source_file` / `edit_source_file` / `run_command` so I can execute the 11 staged tasks in `new-test2`.

**Contracts confirmed from `new-test2` docs (no architecture change needed):**
- Routes: `GET /api/kpis`, `/api/timeseries`, `/api/devices`, `/api/anomalies`, `/api/stream` (SSE), `/healthz`.
- Data model: Bucket `{windowStart, metric, avg, min, max, p95, count}`, Device Health `{deviceId, status, lastSeenTs}`, Anomaly `{reading, zScore, detectedTs}`.
- Inbound: consumes the Telemetry Generator's `/stream` SSE of `Reading {id, deviceId, siteId, metric, value, unit, ts}`.
- Domain rules: Ring Buffer = last 60 min, no persistence; buckets 10s/1m/5m; health online<5s / stale<30s / offline; anomaly |z| >= ANOMALY_K (default 3); `stale:true` on every response when the generator is down, never dropping responses.
- Config: `GENERATOR_URL`, `RING_WINDOW_MS` (3600000), `ANOMALY_K` (3), `PORT`.

**Global rules honored:** functions <=25 lines, nesting <=3, camelCase/PascalCase, docstrings explaining *why*, Vitest, >=80% coverage, integration tests for every route, all outbound network mocked.

**Execution order:** the 11 tasks exactly as staged — scaffold → ring buffer → ingestion client → device health → buckets → anomalies → stale plumbing → REST → SSE → tests/coverage → verify. Each task is marked in-progress when picked up and done only after its tests pass.

**Verification gate:** the final task reports real output from `npx tsc --noEmit` and `npx vitest run --coverage` — no success claimed without it.

**Note:** this plan touches only `analytics-api` in `new-test2`. The Telemetry Generator and Dashboard build-outs stay separate.
