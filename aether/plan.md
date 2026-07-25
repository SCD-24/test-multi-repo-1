## Build out the Telemetry Generator (`telemetry-generator`, member `new-test1`)

The component is already declared on this member's canvas — **no architecture change is needed**. `new-test1` is greenfield (docs only, no `package.json`, no `src/`), so this plan scaffolds the repo and implements the component to its declared spec.

### Contract (from the canvas + glossary, unchanged)
- **Routes:** `GET /stream` (SSE), `GET /healthz`.
- **Reading:** `{ id, deviceId, siteId, metric, value, unit, ts }`; metric ∈ `temperature` (C) | `humidity` (%) | `power_draw` (W).
- **Fleet:** fixed 12 Devices across `site-north` / `site-central` / `site-south` (4 each).
- **Event:** emits `reading`.
- **Config:** `EMIT_INTERVAL_MS` (1000), `ANOMALY_RATE` (0.02), `DROPOUT_RATE` (0.01), `PORT` (4001).
- **Tech:** Node.js, TypeScript, Express (HTTP + SSE), Vitest.

### Decisions from your answers
- **1 Reading per tick** — each tick picks one random *live* device and one random metric.
- **Live-only stream** — no backfill on connect; the Analytics API owns the 60-minute Ring Buffer.
- **Unseeded `Math.random`** — tests assert ranges and statistical properties (over many ticks), never exact values.

### Design
Small, independently testable units; randomness isolated behind an injectable `rng: () => number` so tests can drive edge cases deterministically without a global seed.

| Module | Responsibility |
|---|---|
| `src/config.ts` | Parse/validate env, apply defaults, fail fast on bad values |
| `src/domain/reading.ts` | `Reading` type, metric units, id generation |
| `src/domain/fleet.ts` | The fixed 12-device / 3-site fleet |
| `src/domain/metricProfiles.ts` | Per-metric baseline range + noise band |
| `src/generator/valueSynthesizer.ts` | Normal in-band value for a device+metric |
| `src/generator/anomalyInjector.ts` | At `ANOMALY_RATE`, replace with an out-of-band spike |
| `src/generator/dropoutController.ts` | Per-device silence-window state machine; a silent device is skipped entirely so downstream health goes online → stale → offline |
| `src/generator/readingGenerator.ts` | One tick → one `Reading` (or none, if the picked device is silent) |
| `src/generator/emitter.ts` | Interval scheduler + `EventEmitter` emitting `reading` |
| `src/http/sseHub.ts` | Subscriber registry, SSE headers, `event: reading` frames, keepalive comments, cleanup on client close |
| `src/http/server.ts` | Express app: `/stream`, `/healthz` |
| `src/index.ts` | Wiring + graceful shutdown |

**Error handling:** invalid config exits non-zero at startup; a dead SSE socket is unregistered rather than throwing; `/healthz` reports uptime, subscriber count, and total readings emitted.

### Global rules honored
Functions ≤25 lines, nesting ≤3, camelCase/PascalCase, docstrings explaining *why*, Vitest, ≥80% coverage, integration tests for both routes. No outbound network exists in this component, so the "mock external calls" rule is vacuous here.

### Verification gate
Final task reports real output from `npx tsc --noEmit` and `npx vitest run --coverage`. Coverage below 80% or any type error means the task is not done. (`run_command` has a 15s timeout — if the full suite can't finish in one call I'll run it in targeted slices and say so explicitly.)

### Out of scope / follow-ups
- The `telemetry-generator → analytics-api` connection is **not declared on either canvas**, and `new-test2` has no source and no `GENERATOR_URL` config declared. This plan does not touch `new-test2`. Once the generator is up I'll flag the concrete wire contract (`GET /stream`, `event: reading`, JSON `Reading` payload, default port 4001) so the Analytics API build-out can bind to it.
- No persistence — the generator is stateless beyond in-process dropout state, by design.

### Tasks
1. Scaffold repo (package.json, tsconfig, vitest config, .gitignore, scripts)
2. Config module + tests
3. Reading type, fleet, metric profiles + tests
4. Value synthesizer + tests
5. Anomaly injector + tests
6. Dropout controller + tests
7. Reading generator + tests
8. Emitter/scheduler + fake-timer tests
9. SSE hub + Express server + integration tests for `/stream` and `/healthz`
10. Entrypoint wiring + graceful shutdown
11. Verify: `tsc --noEmit`, `vitest run --coverage` ≥ 80%
