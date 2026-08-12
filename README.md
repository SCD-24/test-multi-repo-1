# Data Generator

Synthesizes IoT sensor telemetry for a fixed fleet of 12 devices across 3 sites, and generic
objects on demand, fanning both out live over Server-Sent Events. It is the head of the pipeline:
it holds no history and has no upstream dependency.

- `GET /stream?type=telemetry|object` — live SSE feed. The `?type` parameter selects the data
  kind per connection; when omitted the `GENERATOR_TYPE` environment variable is used as the
  default (which itself defaults to `telemetry`). Telemetry frames use event name `reading`;
  object frames use event name `object`. No backfill on connect; the 60-minute window is the
  Analytics API's job.
- `GET /healthz` — uptime, subscriber count, readings emitted, whether emission is running.

Configuration lives in [.env.example](.env.example). Architecture docs are under
[docs/architecture/overview.md](docs/architecture/overview.md).

## Local commands

```bash
npm run dev        # tsx watch src/index.ts
npm run build      # tsc -p tsconfig.json
npm start          # node dist/index.js (requires build)
npm test           # vitest run
npm run typecheck  # tsc --noEmit
```

## Running the full pipeline

The three services are separate repositories and are started independently, in dependency order.
Each needs its own terminal.

| Order | Service | Repo | Port | Depends on |
| --- | --- | --- | --- | --- |
| 1 | Data Generator | `new-test1` | `4001` | — |
| 2 | Analytics API | `new-test2` | `4002` | generator on `4001` |
| 3 | Dashboard | `new-test3` | `5173` | Analytics API on `4002` |

```bash
# terminal 1 — this repo
npm run dev                       # serves http://localhost:4001/stream

# terminal 2 — new-test2
npm run dev                       # GENERATOR_URL defaults to http://localhost:4001/stream

# terminal 3 — new-test3
npm run dev                       # VITE_ANALYTICS_API_URL defaults to http://localhost:4002
```

Then open <http://localhost:5173>.

Notes on start order and failure modes:

- **Order is a convenience, not a requirement.** The Analytics API retries the generator forever
  with exponential backoff (250 ms → 5 s), so starting it first is fine — it simply reports
  `stale: true` until the generator appears.
- **Two distinct "not live" states.** `stale: true` in an API response means *the API* lost the
  generator; the dashboard's disconnected banner means *the browser* lost the API. They are
  independent and can appear together.
- **Charts start empty.** The generator replays no history and the dashboard fetches none, so
  time-series charts fill in only as new readings arrive.
- **Cross-origin.** The browser calls the API directly from `http://localhost:5173`, so the API's
  `CORS_ORIGIN` must name that origin (it is the API default).

### Verifying each hop by hand

```bash
curl -N http://localhost:4001/stream | head -20               # raw telemetry frames
curl -N 'http://localhost:4001/stream?type=object' | head -20 # raw object frames
curl -s http://localhost:4002/healthz                         # "connected": true once ingesting
curl -s http://localhost:4002/api/kpis                        # "stale": false with live data
```
