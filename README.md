# Route 115

A departure board for **Bus Éireann route 115**, the bus between Enfield, Kilcock, Maynooth University and Dublin (S. O'Casey Bridge). It also shows the **115C** and **115X** Mullingar variants when they serve the stop you picked.

Pick a direction and a stop. The board lists the next departures and arrivals, with the scheduled time, the realtime time, and how long until the bus. Delays, early buses, cancellations and skipped stops are highlighted. A map shows the route and, when the feed has them, live bus positions. The page refreshes itself.

It is a small full-stack project aimed at a summer software internship: one command to run, tests on the timetable logic, and a write-up in [HOW_IT_WORKS.md](HOW_IT_WORKS.md) that explains the data.

![Route 115 departure board in demo mode, Enfield towards Dublin](docs/screenshot.png)

## Features

- Direction and stop picker. Enfield (Street Side Cafe), towards Dublin, is the default. Maynooth University is one of the pinned stops.
- Next departures and arrivals. The last stop of a trip is shown as an arrival.
- Scheduled time, expected time, and a "due in" label that counts down.
- Delays of two minutes or more, early buses, cancellations and skipped stops are marked.
- 115C and 115X trips appear on the same board, with their own route badge.
- Auto-refresh every 30 seconds. The clock on the page ticks sooner than that.
- A map of the route, the stops, and bus positions.
- **Demo mode** when no API key is set, so the app runs immediately after clone. A banner says so.
- **Live mode** when `NTA_API_KEY` is set. The key stays on the server.

## Tech stack

| Piece    | Choice                    |
| -------- | ------------------------- |
| Language | TypeScript                |
| UI       | React, Vite               |
| API      | Express                   |
| Map      | Leaflet and OpenStreetMap |
| Tests    | Vitest                    |
| Style    | ESLint and Prettier       |
| CI       | GitHub Actions            |

The browser never sees the NTA key. Vite proxies `/api` to Express during development. In production, Express serves the built page and the API from one process.

## Run it

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

### Without an API key (demo mode)

Do nothing with secrets. `npm run dev` loads a trimmed copy of the real NTA timetable for routes 115, 115C and 115X, then overlays a sample GTFS-Realtime snapshot (a few delays, one cancellation, one skipped stop, and a couple of bus positions). The amber **Demo data** banner is the signal that this is not the live feed.

The sample delays are reapplied to whatever the next buses are, so the board is still interesting after the morning the snapshot was captured.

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

4. Restart `npm run dev`.

The server sends the key as the `x-api-key` header. It polls two feeds every 30 seconds:

- Trip updates: `https://api.nationaltransport.ie/gtfsr/v2/TripUpdates?format=json`
- Vehicle positions: `https://api.nationaltransport.ie/gtfsr/v2/Vehicles?format=json`

Static timetables do not need the key. On startup in live mode the server downloads [GTFS_Realtime.zip](https://www.transportforireland.ie/transitData/Data/GTFS_Realtime.zip), keeps only route 115, and caches the result for 12 hours under `.cache/` (gitignored). That zip is the timetable the NTA says to join with the realtime feed. Until the download finishes, the bundled timetable is used. If the key is rejected, the page says so and keeps showing the schedule.

`.env` is gitignored. Do not commit a key.

### Production-style run

```bash
npm run build
npm start
```

Express serves the built client and the API on port 3001.

## Project structure

```
client/                 React UI (Vite root)
server/src/index.ts     process entry: config, store, HTTP
server/src/app.ts       Express routes
server/src/board.ts     turns a timetable + feed into a JSON board
server/src/gtfs/        CSV parser, calendar, departures, zip trimmer
server/src/realtime/    GTFS-Realtime parser, delay rules, demo snapshot
server/data/demo/       bundled timetable and sample realtime snapshot
shared/                 time formatting used by the server and the browser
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

The tests cover CSV parsing, which calendar dates a service runs, scheduled departures (including a trip past midnight), delay maths, cancellations, skipped stops, delay propagation, the demo snapshot, and the HTTP API in demo mode. GitHub Actions runs lint, format, types, tests and the production build.

To rebuild the bundled timetable from a fresh zip:

```bash
npm run trim-gtfs -- /path/to/GTFS_Realtime.zip
npx tsx scripts/write-demo-snapshot.ts
```

## How it works

[HOW_IT_WORKS.md](HOW_IT_WORKS.md) walks through GTFS, GTFS-Realtime, the request path, and the design choices. It ends with interview questions and short answers.

## Future improvements

- A toggle to hide 115C and 115X.
- Service alerts, if the NTA adds that feed.
- Irish stop names from `translations.txt`.
- Remembering more than one favourite stop.
- A punctuality chart from stored delays.
- Drawing demo buses along the road shape, rather than in a straight line between stops.

## Data and licence

The timetable and the sample snapshot are derived from the National Transport Authority's GTFS and GTFS-Realtime feeds, published under [Creative Commons Attribution 4.0](https://data.gov.ie/licence). See [server/data/demo/SOURCE.md](server/data/demo/SOURCE.md).

The code of this project is [MIT](LICENSE). This project is not affiliated with the NTA, Transport for Ireland, or Bus Éireann.
