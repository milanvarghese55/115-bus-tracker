# Route 115

A departure board for **Bus Éireann route 115**, the bus between Enfield, Kilcock, Maynooth University and Dublin (S. O'Casey Bridge). It also shows the **115C** and **115X** Mullingar variants when they serve the stop you picked.

This repository is now an **Irish Transit Ingestion & Probabilistic ETA Engine**: the original TypeScript board stays intact, and a Java 21 / Spring Boot service stores delay history, computes ST221 statistics, and returns a p50–p90/p95 arrival window.

Pick a direction and a stop. The board lists the next departures and arrivals, with the scheduled time, the realtime time, and how long until the bus. Delays, early buses, cancellations and skipped stops are highlighted. Tap a bus to open its stop-by-stop journey, pick a destination, and see the estimated arrival. A map shows the route and, when the feed has them, live bus positions. The page refreshes itself.

It is a small full-stack project aimed at a summer software internship: one command to run the board, an optional Docker stack for the statistics engine, tests on the timetable and the estimators, and a write-up in [HOW_IT_WORKS.md](HOW_IT_WORKS.md) that explains the data.

![Route 115 departure board in demo mode, Enfield towards Dublin](docs/screenshot.png)

## Features

- Direction and stop picker. Enfield (Street Side Cafe), towards Dublin, is the default. Maynooth University is one of the pinned stops.
- Favourite stops, with direction, saved in the browser so Enfield, Maynooth University and Dublin are one tap away.
- Route filters for `115`, `115C` and `115X`, with a count on each toggle and a clear empty state.
- A glanceable **Next bus** card: countdown, route badge, scheduled versus expected time, and delay or status.
- Next departures and arrivals. The last stop of a trip is shown as an arrival.
- Scheduled time, expected time, and a "due in" label that counts down.
- Delays of two minutes or more, early buses, cancellations and skipped stops are marked.
- Tap a bus to open a stop-by-stop timeline: passed stops, the boarding stop, upcoming stops, and propagated delays, skips or cancellations.
- Pick a destination further along the trip. The default is Maynooth University or Dublin when heading inbound, and Enfield when heading outbound. The card shows the estimated arrival and the journey duration.
- Selecting a bus on the board highlights it on the map. Clicking a bus marker selects it on the board.
- Auto-refresh every 30 seconds. The clock on the page ticks every second.
- A map of the route, the stops, and bus positions. Demo buses follow the road shape, not a straight line between stops.
- **Demo mode** when no API key is set, so the app runs immediately after clone. A banner says so.
- **Live mode** when `NTA_API_KEY` is set. The key stays on the server.
- When the Java engine is running, the board also shows a probabilistic arrival window, on-time rate with a Wilson interval, and a delay-distribution summary labelled `SIMULATED` or `LIVE`.

## Architecture

```mermaid
flowchart LR
  subgraph nta [NTA]
    TripUpdates[TripUpdates JSON]
    Vehicles[Vehicles JSON]
    Timetable[GTFS extract]
  end
  subgraph ts [TypeScript board]
    Express[Express :3001]
    React[React / Vite :5173]
  end
  subgraph engine [Java engine :8080]
    Poller[GTFS-RT poller]
    Stats[Pure Java stats]
    Api[REST + OpenAPI]
  end
  Postgres[(PostgreSQL 16)]
  Redis[(Redis)]
  Timetable --> Express
  TripUpdates --> Express
  Vehicles --> Express
  Express --> React
  Timetable --> Poller
  TripUpdates --> Poller
  Vehicles --> Poller
  Poller --> Postgres
  Postgres --> Stats
  Stats --> Api
  Api --> Redis
  Redis --> Api
  Api --> React
```

The browser still talks to Express for the live board. Vite proxies `/engine` to the Java service. If the engine is down, `npm run dev` keeps working and the reliability panel stays hidden.

## Tech stack

| Piece  | Choice                                    |
| ------ | ----------------------------------------- |
| Board  | TypeScript, React, Vite, Express, Leaflet |
| Engine | Java 21, Spring Boot 3.5, Maven Wrapper   |
| Store  | PostgreSQL 16, Flyway                     |
| Cache  | Redis                                     |
| Tests  | Vitest, JUnit 5, Testcontainers, k6       |
| Style  | ESLint and Prettier                       |
| CI     | GitHub Actions                            |

## Run it

You need Node.js 20 or newer. The board alone does not need Docker or Java.

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

### With the statistics engine

You need Docker, plus the Node board above.

```bash
docker compose up --build
npm run dev
```

The engine listens on [http://localhost:8080](http://localhost:8080). Swagger UI is at [http://localhost:8080/swagger-ui.html](http://localhost:8080/swagger-ui.html). First boot seeds about four weeks of labelled `SIMULATED` delay history from the bundled route 115 timetable.

### Without an API key (demo mode)

Do nothing with secrets. `npm run dev` loads a trimmed copy of the real NTA timetable for routes 115, 115C and 115X, then overlays a sample GTFS-Realtime snapshot. The amber **Demo data** banner is the signal that this is not the live feed.

The Java engine, when no `NTA_API_KEY` is set, stays in `DEMO` mode and labels every statistics response `SIMULATED`.

### With an API key (live mode)

1. Create a free account at [developer.nationaltransport.ie](https://developer.nationaltransport.ie/).
2. Subscribe to the **GTFS-Realtime** product. The portal gives you a primary key and a secondary key.
3. Copy `.env.example` to `.env` and set the primary key:

```bash
cp .env.example .env
```

```
NTA_API_KEY=your-primary-key
```

4. Restart `npm run dev`. For the engine, export the same variable before `docker compose up`.

The server sends the key as the `x-api-key` header. It polls two feeds every 30 seconds:

- Trip updates: `https://api.nationaltransport.ie/gtfsr/v2/TripUpdates?format=json`
- Vehicle positions: `https://api.nationaltransport.ie/gtfsr/v2/Vehicles?format=json`

`.env` is gitignored. Do not commit a key.

### Production-style run

```bash
npm run build
npm start
```

Express serves the built client and the API on port 3001. `/engine` is proxied to `ENGINE_URL` (default `http://127.0.0.1:8080`) and returns 503 if the engine is down.

## Engine API

| Method | Path                                                          | What it returns                                                                   |
| ------ | ------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| GET    | `/engine/api/status`                                          | `LIVE` vs `DEMO`, ingest freshness, row count, Redis reachability, cache counters |
| GET    | `/engine/api/distribution?routeId=115&stopId=…&directionId=1` | n, mean, sample sd, p50/p90/p95, on-time rate, mean CI, Wilson CI                 |
| GET    | `/engine/api/reliability?routeId=115&directionId=1`           | Most delayed stop-hour buckets on the corridor                                    |
| GET    | `/engine/api/eta?tripId=…&stopId=…&destinationStopId=…`       | p50/p90/p95 arrival window                                                        |
| GET    | `/engine/api/board?stopId=…&directionId=1`                    | Probabilistic departure board                                                     |
| GET    | `/actuator/prometheus`                                        | Cache hit/miss/fallback counters                                                  |

## Benchmarks

Measured on 23 December 2026 against the local Docker stack after the demo seeder wrote **44,372** `SIMULATED` delay observations. k6 ran on the same machine. `board.js` uses 10 VUs for 20 s and sleeps 0.1 s between iterations, so its request rate is sleep-bound. `cold.js` hits `/distribution` with 5 VUs for 15 s and no sleep.

| Scenario                                      | Requests | Throughput      | p50        | p95        | p99        | Error rate |
| --------------------------------------------- | -------- | --------------- | ---------- | ---------- | ---------- | ---------- |
| Warm Redis (`board.js`)                       | 3,834    | 191.039 req/s   | 1.507 ms   | 3.639 ms   | 11.231 ms  | 0.00%      |
| Cold start, then cache fills (`board.js`)     | 3,770    | 187.962 req/s   | 1.392 ms   | 3.152 ms   | 4.853 ms   | 0.00%      |
| Distribution, 5 VUs, no sleep (`cold.js`)     | 51,578   | 3,438.322 req/s | 1.189 ms   | 2.379 ms   | 4.488 ms   | 0.00%      |
| Redis paused, PostgreSQL fallback (`cold.js`) | 150      | 9.888 req/s     | 505.076 ms | 507.911 ms | 508.922 ms | 0.00%      |

The cold-start run still returned HTTP 200 on every request. The slowest request in that run was 491.969 ms, which is the first miss while the board query ran against PostgreSQL. With Redis paused, every request still returned 200; latency sits near the 250 ms Redis timeout, twice, because a read-through does a get and a later status ping can wait as well.

## Project structure

```
client/                 React UI (Vite root)
server/src/index.ts     process entry: config, store, HTTP
server/src/app.ts       Express routes
server/src/board.ts     turns a timetable + feed into a JSON board
server/src/trip.ts      stop-by-stop timeline for one selected trip
server/src/gtfs/        CSV parser, calendar, departures, zip trimmer
server/src/realtime/    GTFS-Realtime parser, delay rules, demo snapshot
server/data/demo/       bundled timetable and sample realtime snapshot
shared/                 time formatting, journey ETA, route filters, road-shape interpolation
engine/                 Java 21 ingestion, Flyway schema, stats, Redis cache, OpenAPI
engine/loadtest/        k6 scripts
docker-compose.yml      postgres, redis, engine
scripts/                rebuild the demo timetable from a GTFS zip
.github/workflows/ci.yml
```

## Testing

```bash
npm test             # unit tests
npm run lint         # ESLint
npm run format:check # Prettier
npm run typecheck    # tsc --noEmit
```

```bash
cd engine
./mvnw test          # JUnit + Testcontainers (needs Docker)
```

The TypeScript tests cover CSV parsing, which calendar dates a service runs, scheduled departures (including a trip past midnight), delay maths, cancellations, skipped stops, delay propagation, the trip timeline and destination ETA, route-variant filtering, road-shape interpolation, the demo snapshot, and the HTTP API in demo mode.

The Java tests cover GTFS-RT parsing, hand-computed delay statistics, probabilistic ETA fallback, cache fallback, Flyway, duplicate-poll idempotency, distribution queries, Redis hit/miss, and REST endpoints.

GitHub Actions runs the TypeScript checks and `./mvnw test`.

To rebuild the bundled timetable from a fresh zip:

```bash
npm run trim-gtfs -- /path/to/GTFS_Realtime.zip
npx tsx scripts/write-demo-snapshot.ts
```

To repeat the load test against a running engine:

```bash
k6 run engine/loadtest/board.js
k6 run engine/loadtest/cold.js
```

## How it works

[HOW_IT_WORKS.md](HOW_IT_WORKS.md) walks through GTFS, GTFS-Realtime, the ingestion pipeline, the PostgreSQL schema, Redis caching, the ST221 formulas, and interview questions.

## Future improvements

- Service alerts, if the NTA adds that feed.
- Irish stop names from `translations.txt`.
- Snapping live GPS points onto the road shape when the feed is noisy.

## Data and licence

The timetable and the sample snapshot are derived from the National Transport Authority's GTFS and GTFS-Realtime feeds, published under [Creative Commons Attribution 4.0](https://data.gov.ie/licence). See [server/data/demo/SOURCE.md](server/data/demo/SOURCE.md).

The code of this project is [MIT](LICENSE). This project is not affiliated with the NTA, Transport for Ireland, or Bus Éireann.
