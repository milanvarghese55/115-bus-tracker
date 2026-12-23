# How the route 115 board works

This is the companion to the README. It is written so you can explain the project in a second-year internship interview without hand-waving the data.

## The picture

A passenger in Enfield wants the next bus towards Dublin. The page asks our server for that stop. The server already has the timetable in memory. It finds the trips that stop there, throws away the ones that do not run today, and then adjusts the times if the realtime feed says a bus is late, early, cancelled, or skipping the stop. The browser draws those rows and a map.

```mermaid
flowchart LR
  subgraph nta [National Transport Authority]
    Zip[GTFS_Realtime.zip]
    Trips[TripUpdates JSON]
    Buses[Vehicles JSON]
  end
  subgraph server [Express]
    Timetable[Timetable in memory]
    Cache[Realtime cache]
    Board[buildBoard]
  end
  Zip --> Timetable
  Trips --> Cache
  Buses --> Cache
  Demo[Bundled demo files] --> Timetable
  Demo --> Cache
  Timetable --> Board
  Cache --> Board
  Board --> React[React board and map]
```

Two programs run in development for the board:

- Vite serves the React app on port 5173 and proxies `/api` to Express.
- Express listens on port 3001. It is the only process that talks to the NTA.

One `npm run dev` starts both.

A third process is optional. `docker compose up` starts PostgreSQL, Redis, and the Java engine on port 8080. Vite also proxies `/engine` to that port. If the engine is not running, the React board still loads from Express.

## What GTFS is

GTFS (General Transit Feed Specification) is a zip of CSV files that describe a timetable. The NTA publishes one for Ireland. The file we care about for live data is:

`https://www.transportforireland.ie/transitData/Data/GTFS_Realtime.zip`

It does not need an API key. It is large (the stop-time file alone is hundreds of megabytes) because it covers Dublin Bus, Bus Éireann, Go-Ahead, Luas and Irish Rail. This app keeps only three routes:

| `route_short_name` | `route_id` in the December 2026 feed | Where it goes                                |
| ------------------ | ------------------------------------ | -------------------------------------------- |
| 115                | `2_115_c_a`                          | Dublin – Mullingar, via Enfield and Maynooth |
| 115C               | `2_115C_d`                           | Enfield – Killucan – Mullingar               |
| 115X               | `2_115X_a`                           | Connolly – Mullingar, the express variant    |

The files we actually use:

| File                 | What a row means                                                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `agency.txt`         | Bus Éireann, timezone `Europe/London`                                                                                             |
| `routes.txt`         | The route id, short name and long name                                                                                            |
| `stops.txt`          | A stop id, the public name, and a lat/lon                                                                                         |
| `trips.txt`          | One journey: which route, which service calendar, which direction, the headsign ("Dublin", "Mullingar", "Maynooth University", …) |
| `stop_times.txt`     | The time that trip reaches each stop, in order                                                                                    |
| `calendar.txt`       | Which weekdays a service id runs, and the date range                                                                              |
| `calendar_dates.txt` | Extra days added, or days removed                                                                                                 |
| `shapes.txt`         | The line on the map, downsampled so the bundle stays small                                                                        |
| `feed_info.txt`      | Who published the feed, and the first and last service dates                                                                      |

A stop time looks like this:

```
trip_id,arrival_time,departure_time,stop_id,stop_sequence
6067_11665,21:50:00,21:50:00,8310B103381,8
```

That is trip `6067_11665` leaving stop `8310B103381` (Enfield, stop code 103381) at 21:50.

### Times can be later than 24:00

GTFS lets the hour be 24 or more. `25:10:00` means 01:10 the next morning, still attached to the service date the bus started on. If you parsed that as a normal clock you would either crash or show the bus on the wrong day. `shared/time.ts` does the rollover, then converts Irish civil time to a UTC `Date`. Ireland and the UK use the same offset, which is why the feed's timezone says `Europe/London` and the UI says Irish time.

### Direction

`direction_id` is `0` or `1`. On this route, `1` is towards Dublin and `0` is towards Mullingar. Headsigns are not the same thing as direction: a westbound trip might end at Enfield, at Maynooth University, or at Mullingar. The row shows the headsign. The toggle is the direction.

The two sides of the road are different stop ids. Enfield towards Dublin is `8310B103381`. Enfield towards Mullingar is `8310B1332301`. The paper timetable calls that stop **Street Side Cafe**. The NTA file only says "Enfield", so the alias lives in `server/src/gtfs/labels.ts`.

### Which trips run today

A trip points at a `service_id`. That id runs on a date when:

1. A `calendar_dates.txt` row with `exception_type` 2 removes it, or
2. A row with `exception_type` 1 adds it, or
3. The weekly flags in `calendar.txt` say so, and the date is inside `start_date` and `end_date`.

The NTA uses both styles. Some service ids are a single Wednesday. Others are "every Monday until June, except these bank holidays". `serviceRunsOn` in `server/src/gtfs/calendar.ts` implements that, and the tests cover each case.

We look at yesterday, today and tomorrow. Yesterday matters for a trip that started before midnight and is still running. Tomorrow matters so that a query at 23:00 still shows the first bus in the morning. The window is from 45 minutes ago (a late bus may not have reached us yet) to 20 hours ahead.

The last stop on a trip is labelled an **arrival**. Every earlier stop is a **departure**. The passenger-facing time is the arrival time at the terminus and the departure time everywhere else.

## What GTFS-Realtime is

GTFS-Realtime is a protobuf feed of updates on top of that timetable. The NTA serves it as JSON from:

- `https://api.nationaltransport.ie/gtfsr/v2/TripUpdates?format=json`
- `https://api.nationaltransport.ie/gtfsr/v2/Vehicles?format=json`

Both need the header `x-api-key`. You get the key by registering at [developer.nationaltransport.ie](https://developer.nationaltransport.ie/) and subscribing to the GTFS-Realtime product. There is no separate realtime feed for route 115. We download the national feed and keep the entities whose `route_id` or `trip_id` we know.

A trip update says how one trip is doing:

```json
{
  "id": "sample-1",
  "tripUpdate": {
    "trip": {
      "tripId": "6067_11665",
      "routeId": "2_115_c_a",
      "scheduleRelationship": "SCHEDULED"
    },
    "stopTimeUpdate": [
      {
        "stopSequence": 8,
        "stopId": "8310B103381",
        "departure": { "delay": 180 }
      }
    ]
  }
}
```

`delay` is seconds. `180` means three minutes late. The feed can also send an absolute Unix time. A whole trip can be `CANCELED`. One stop can be `SKIPPED`, which means the bus is running but it will not call at that stop.

The NTA's JSON uses the protobuf JSON names (`tripUpdate`, `stopTimeUpdate`). Older examples use snake_case (`trip_update`). Enums arrive as strings (`CANCELED`) or as integers (`3`). `parseFeed` accepts all of those. The American spelling `CANCELED` is the one in the spec. We also accept `CANCELLED`.

### How a delay becomes a row

`applyTripUpdates` joins each scheduled call to the trip update with the same `trip_id`:

| What the feed says                              | What we show                                                                  |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| No update for this trip                         | On time. Expected time equals the timetable.                                  |
| `delay` under 2 minutes                         | Expected time moves, status stays "On time". Small jitter is not highlighted. |
| `delay` of 2 minutes or more                    | Status **Delayed**.                                                           |
| `delay` of −1 minute or more                    | Status **Early**.                                                             |
| Absolute `time` and a `delay`                   | The absolute time wins.                                                       |
| Trip `CANCELED`                                 | Status **Cancelled**. It stays on the board so you can see it.                |
| Stop `SKIPPED`                                  | Status **Skipped**.                                                           |
| An earlier stop has a delay, this stop does not | The earlier delay is carried forward.                                         |

That last rule is in the GTFS-Realtime spec. A long route like the 115 often only includes the next few stops in the feed, not all 25. If the bus was three minutes late at Kilcock and Maynooth has no row of its own, Maynooth is three minutes late too, until a later stop publishes a new number. The tests cover propagation, including the case where a later stop replaces the carried delay, and the case where the earlier stop only has an absolute time.

After the join we drop buses whose expected time is more than 30 seconds in the past. A cancellation stays visible for 15 minutes after the scheduled time. We then sort by the expected time, because an early bus can overtake the one that was due first, and we keep 24 rows so a quieter Sunday still has room for a 115X after a run of 115s.

Vehicle positions are a separate list: an id, a trip, a lat/lon, and sometimes a bearing. The map draws them. In live mode they come from the Vehicles feed. In demo mode we place a bus where it should be along the trip, shifted back by its delay. Each stop is snapped onto the GTFS road shape, then the bus walks that polyline between the two stops. That follows the bends through Kilcock and Maynooth instead of cutting a straight line across fields. If a trip has no shape, the old stop-to-stop line is the fallback.

## Demo mode and live mode

`openStore` looks at `NTA_API_KEY`.

**No key.** Mode is `demo`. Every request builds a GTFS-Realtime message with `synthesizeDemoFeed`. It reads `server/data/demo/realtime-snapshot.json`, pulls out the pattern (delay, cancel, skip, and whether that trip had a vehicle), and copies the pattern onto the next real trips at the selected stop. The same `applyTripUpdates` function then runs. The banner says **Demo data** so nobody mistakes the sample delays for the live road.

The snapshot file itself is a realistic message for Enfield on the morning of 9 December 2026, with real trip ids from the extract. Keeping it as a real feed means the parser tests and the running app share one format. Rebinding is what stops the board going empty the next day.

**Key set.** Mode is `live`. Two things start in the background:

1. Every 30 seconds, download TripUpdates and Vehicles, parse them, and keep only route 115. All browsers share that one cache. We do not call the NTA once per page view.
2. Download `GTFS_Realtime.zip` if the cached copy is older than 12 hours, trim it with the same code that built the demo files, and swap the in-memory timetable.

The refresh matters. The NTA has warned that trip ids are generated for a feed and can change when the timetable is republished. A realtime update joins on `trip_id`. If we kept a months-old timetable, the live delays would not match any trip and every bus would look "on time". Route ids for the 115 have been stable (`2_115_c_a` and so on), so vehicle positions can still be filtered by route while the trim is running. If the key is wrong, the store records the HTTP status and the page says the live feed is unavailable. It keeps showing the timetable. It does not silently pretend the sample delays are live.

## Request path, concretely

1. The browser loads `/api/meta` once. That is the stop lists (ordered along the route, with Enfield, Maynooth University, Kilcock, S. O'Casey Bridge and a few others flagged), the direction labels, and the route polylines.
2. It loads `/api/departures?stopId=8310B103381&directionId=1`.
3. `scheduledCalls` walks the stop times for that stop. For each one it checks direction, then `isServiceActive` for yesterday, today and tomorrow, then converts the GTFS clock to a `Date` and keeps it if it sits in the window.
4. Demo or live updates are applied.
5. The JSON comes back with ISO times, a delay in seconds, and a status. The browser formats "21:53" and "1 hr 12 min" with the same functions the tests use (`shared/time.ts`), and recomputes the due label every 15 seconds. A full refresh happens every 30 seconds, and again when you change stop or direction.
6. Changing direction looks for the stop with the same display name on the other side of the road. Enfield and Maynooth University both have one.
7. Tapping a bus asks `/api/trip?tripId=…&stopId=…&serviceDate=…`. The server rebuilds every stop on that trip, applies the same delay rules, and marks each stop as passed, boarding, or upcoming. The browser then lets you pick a destination further along and computes arrival time and journey duration from those expected clocks.

The UI is deliberately small: a hero for the next bus, a list for the ones after it, and a map. Leaflet draws the shape, a dot per stop, and a badge per bus. Tiles come from OpenStreetMap. There is no map API key. Favourite stops and the route filters live in the browser (`localStorage`), not on the server.

## Design decisions and trade-offs

**Express and React, rather than a single framework that hides the server.** The thing an interviewer will ask about is "where does the key live?". A separate Express process makes that obvious. Vite's proxy is the only clever bit, and it is five lines.

**A trimmed timetable in the repo.** The full zip is about 160MB compressed and the stop-time file is far larger uncompressed. Cloning the project and running it should not start with a huge download. The trimmer streams the zip and only keeps route 115, so a refresh does not hold the national file in memory. Shapes are cut down to 160 points. The cost is that demo mode does not notice a timetable change until someone re-runs `npm run trim-gtfs`. Live mode does that refresh itself.

**One apply function for both feeds.** Demo mode builds a message in the same shape as the NTA and then calls the same code. If the delay rule is wrong, it is wrong in one place, and the tests hit that place with hand-written updates rather than with the whole national feed.

**Polling, and a shared cache.** The NTA feed is a snapshot, not a push. Thirty seconds is polite and matches how often the board needs to change. Caching on the server means ten open tabs are one request to the NTA, not ten.

**Highlight threshold of two minutes.** A 30 second delay is real but it is not what you cross the road for. The expected clock still moves. The amber "Delayed" state starts at 120 seconds. Early starts at 60 seconds the other way.

**In-memory state for one route.** A `Map` from stop id to stop times is enough for a few thousand trips. There is no database. That would be the wrong tool until we stored history or served every route in Ireland.

**Alias for Street Side Cafe.** Putting a local name in the UI is honest only if the code says it is an alias. The raw NTA name is still on the stop object as `name`.

**Timeline on the server, destination maths in the browser.** The stop list needs the timetable and the realtime join, so it stays next to the board. Once those expected times exist, picking Maynooth or Dublin is a subtraction. Doing that in the browser keeps the destination picker instant.

**Demo buses follow `shapes.txt`.** A straight line between stops is easier, and it is wrong on this corridor: the road dog-legs. Snapping each stop to the nearest point on the shape, then interpolating by distance along the line, is enough for a demo. Live mode still trusts the GPS point from the Vehicles feed.

**Filters and favourites stay in the browser.** They are personal, they do not need the API key, and they should survive a refresh. The server still returns every variant so the toggles can show counts.

## Things that will go wrong, and what the code does

| Situation                             | Behaviour                                                   |
| ------------------------------------- | ----------------------------------------------------------- |
| No `NTA_API_KEY`                      | Demo banner, bundled timetable, sample delays               |
| Key rejected (401)                    | Timetable stays, banner says the live feed failed           |
| GTFS download fails                   | Bundled timetable stays, `refreshError` is shown            |
| Trip id not in the timetable          | That update is ignored. The row stays on the scheduled time |
| Stop id the client invented           | `404`                                                       |
| A bus already left                    | Dropped, unless it is a recent cancellation or skip         |
| Feed uses snake_case or numeric enums | Parser accepts them                                         |

## Interview questions

**What is GTFS?**
A zip of CSV files: routes, stops, trips, stop times, and a calendar. It is the planned timetable, not where the bus is right now.

**What is GTFS-Realtime?**
A second feed, usually protobuf, of trip updates and vehicle positions that refer back to the GTFS trip ids. We use the NTA's JSON form. A delay is seconds relative to the timetable.

**How do you join them?**
On `trip_id`, then on `stop_sequence` or `stop_id` for the stop the passenger asked about. The static file and the realtime file have to be from the same generation of ids, which is why live mode refreshes `GTFS_Realtime.zip` instead of trusting the copy in git forever.

**Why is 25:10 a valid time?**
The trip started yesterday. GTFS keeps every stop on the service date the trip started, and lets the hour pass 24. Otherwise a bus at 01:10 would look like it ran the previous evening, or it would fall off the trip.

**How do you know the bus runs on a given date?**
`calendar.txt` says the weekdays and the date range. `calendar_dates.txt` adds or removes individual dates. A removal wins over the weekly calendar. An addition runs the service even if the weekly flags are all zero. The NTA uses both.

**Why is the API key on the server?**
The browser cannot keep a secret. If the key were in the JavaScript bundle, anyone could copy it and use our quota. Express adds `x-api-key` and the React app only talks to `/api`.

**What if the realtime feed never mentions my stop?**
We carry forward the latest delay from an earlier stop on that trip. If the whole trip is missing, we show the timetable and call it on time. Inventing a delay would be worse.

**What is the difference between cancelled and skipped?**
Cancelled means the trip will not run. Skipped means the trip is running but it will not serve this stop. Both are shown in red, with different words, because the thing you do next is different.

**Why sort by the expected time?**
A bus that is eight minutes early can arrive before the one that was scheduled first. The passenger wants the order they will actually show up in.

**Why does demo mode exist?**
So a recruiter, or you in an interview, can run the app without signing up to the NTA. The timetable is real. The delays are a labelled sample. The banner is there so the sample is not mistaken for the live road.

**How do you test code that depends on "now"?**
Every function takes `now` as an argument. The tests pass a fixed `Date`, such as `2026-12-09T08:00:00Z`. Nothing in the timetable logic reads the system clock except the HTTP layer, which has a default of `new Date()` at the edge.

**What breaks if the NTA republishes the timetable?**
Trip ids can change. Delays would stop matching and every row would look on time. Live mode downloads a new zip, trims route 115, and swaps it in. Demo mode keeps the bundled extract until you run the trim script. Vehicle positions can still be filtered by route id, which has been stable.

**Why not put the whole national feed in the browser?**
It is enormous, the key would leak, and the browser would redo the join on every laptop. The server does it once and sends up to 24 rows.

**How would you scale it past one route?**
Keep the trim-and-index approach, but store the index in a database or a memory map per route, and keep polling the national realtime feed once. The expensive part is the national stop-time file, which we already stream. I would not poll the NTA from each user.

**What licence is the data under, and what licence is the code under?**
The NTA data is Creative Commons Attribution 4.0. The code is MIT. The README and the footer say both, and that this is not an official Bus Éireann or NTA app.

**Why Express and Vite, in one sentence?**
Express holds the key and the timetable, Vite is a fast React dev server, and a proxy makes them look like one origin so the browser stays simple.

**How does the journey timeline get its times?**
The board only needed one stop. The timeline asks for the whole trip, rebuilds a scheduled call at every stop, and runs the same `applyTripUpdates` join. A delay at Enfield is carried forward to Maynooth unless a later stop publishes a new number. Passed, boarding and upcoming are just comparisons of `stop_sequence` with the stop you are waiting at.

**How is the destination ETA calculated?**
Arrival at the chosen stop, minus the expected departure from the boarding stop. If either stop is cancelled or skipped, there is no ETA, because inventing one would send you to a bus that will not pick you up or set you down.

**Why filter 115C and 115X in the browser?**
The server already built the departure rows. Filtering locally keeps the counts honest ("2 buses" on a toggle you just turned off) and avoids another round trip. At least one variant stays on, so the board cannot be emptied by accident.

**Why save favourites in localStorage?**
A commuter checks the same two or three stops. The server does not know who they are, and it should not. `localStorage` keeps Enfield towards Dublin, Maynooth University, and the Dublin stop for the trip home, including direction, on that phone.

**Why interpolate demo buses along the shape?**
The map already draws `shapes.txt`. If the demo bus cut a straight line between stops it would leave the red line at every bend. Snapping stops onto the shape and walking the polyline keeps the badge on the road. Live buses still use the GPS coordinate from the feed.

## The Java ingestion and ETA engine

The TypeScript board answers "when is the next bus?". The Java service answers "how late is this stop usually, and what arrival window should I trust?". It lives in `engine/`, talks to PostgreSQL and Redis, and never replaces Express.

```mermaid
flowchart TD
  Start[Startup] --> Load[Load bundled GTFS]
  Load --> Mode{NTA_API_KEY set?}
  Mode -->|no| Seed[Seed 28 days of SIMULATED delays]
  Mode -->|yes| Poll[Poll TripUpdates and Vehicles every 30s]
  Seed --> Store[(PostgreSQL)]
  Poll --> Dedup[Unique observation_key]
  Dedup --> Store
  Store --> Stats[Pure Java DelayStatistics]
  Stats --> Cache{Redis reachable?}
  Cache -->|yes| Hit[Return cached JSON]
  Cache -->|no| Db[Read PostgreSQL]
```

### Ingestion pipeline

1. On startup the engine loads `server/data/demo/gtfs` (or `/data/demo/gtfs` in Docker) into `route`, `stop`, `trip` and `stop_time`.
2. If `NTA_API_KEY` is blank, mode is `DEMO`. `DemoHistorySeeder` walks the last 28 days, maps each date onto a feed date with the same weekday, and writes one delay observation per stop on every trip that ran. Morning (07:00–09:00) and evening (16:00–18:00) peaks, Friday/Monday extra delay, weekend relief, and delay that grows along the trip are all in the generator. A few trips are marked cancelled; a few stops are marked skipped. Every response is labelled `SIMULATED`.
3. If the key is set, mode is `LIVE`. `NtaPoller` downloads both NTA JSON feeds with the `x-api-key` header, keeps route 115 entities, and persists delays and vehicle positions.
4. Each poll hashes the raw payload. `ingest_run` has `UNIQUE (feed_kind, snapshot_hash)`, so the same snapshot is a replay. Each observation also has `observation_key`. `INSERT … ON CONFLICT DO NOTHING` means a second poll cannot double-count.

The demo snapshot is ingested once after the history seed, still labelled `SIMULATED`.

### PostgreSQL schema and indexes

Flyway migration `V1__schema.sql` creates the tables. The hot statistics query is:

```sql
SELECT delay_seconds FROM delay_observation
WHERE route_id = ? AND stop_id = ? AND direction_id = ? AND hour_of_week = ?
  AND cancelled = FALSE AND skipped = FALSE;
```

That is why the composite index is

```sql
CREATE INDEX delay_obs_hot_idx
  ON delay_observation (route_id, stop_id, direction_id, hour_of_week, observed_at);
```

`hour_of_week` is Monday 00:00 = 0 through Sunday 23:00 = 167, in `Europe/Dublin`. Fallback queries use `(route_id, stop_id, direction_id, day_type)` and `(route_id, direction_id)`.

After `ANALYZE`, `EXPLAIN ANALYZE` on the seeded database (44,372 delay rows) used `delay_obs_hot_idx` for the hour query: **Execution Time: 0.088 ms**, 7 rows. The weekday fallback used `delay_obs_stop_day_idx`: **Execution Time: 0.977 ms**, 690 rows. Before `ANALYZE`, the planner preferred the broader route-direction index and filtered tens of thousands of rows, which is why the seeder runs `ANALYZE delay_observation` when it finishes.

Cancelled and skipped rows stay in the table so a reliability report can count them later. They are excluded from delay percentiles.

### Redis caching

Hot keys are namespaced with `engine:v{cache_version}:…`. Board and ETA TTL is 30 seconds. Distribution and reliability TTL is 300 seconds. A successful ingest that inserts at least one row bumps `cache_version`, so old keys are simply never read again.

`EngineCache` catches every Redis exception and returns a miss. The query then hits PostgreSQL. A paused Redis still produced HTTP 200; it did not produce a 500. Actuator exposes `transit.cache.hits`, `transit.cache.misses` and `transit.cache.fallbacks`, and `/actuator/prometheus` scrapes them.

### ST221 statistics

`DelayStatistics` is plain Java. It has no Spring imports, so a unit test can check it with a calculator.

For a sample \(x_1,\ldots,x_n\):

- Mean: \(\bar{x} = \frac{1}{n}\sum x_i\)
- Sample standard deviation: \(s = \sqrt{\frac{1}{n-1}\sum (x_i-\bar{x})^2}\)
- Percentile, nearest rank: sort the sample, take rank \(\lceil p \cdot n \rceil\)
- On time: delay \(\le 120\) seconds, the same threshold the board uses
- 95% CI for the mean: \(\bar{x} \pm t_{n-1,0.975}\, s/\sqrt{n}\) when \(n < 30\), and \(z = 1.96\) when \(n \ge 30\)
- Wilson score interval for the on-time proportion, which stays inside \([0,1]\)

Worked example, the same numbers as `DelayStatisticsTest`. Delays: \(0, 30, 60, 90, 240\).

- \(n = 5\)
- mean \(= 420 / 5 = 84\)
- squared deviations \(7056, 2916, 576, 36, 24336\), sum \(34920\)
- sample variance \(34920 / 4 = 8730\), \(s = \sqrt{8730} \approx 93.43\)
- p50 rank \(\lceil 2.5 \rceil = 3\), so p50 \(= 60\)
- p90 and p95 ranks are 5, so both are \(240\)
- on-time rate \(= 4/5 = 0.8\)
- \(n < 30\), so the mean CI uses \(t_4 = 2.776\)

If \(n < 8\), confidence is `LOW`. The query then walks a hierarchy: stop+hour → stop+day-type → route+direction → timetable. That avoids quoting a p95 from three buses as if it were a law.

### Probabilistic ETA

`ProbabilisticEtaEngine` is also plain Java. If there is no live delay, the arrival window is scheduled time plus the destination p50 / p90 / p95. If the feed says the bus is already \(d\) seconds late, the predicted delay is at least \(d\), plus any extra delay the history says still accumulates after the boarding stop. A bus cannot become less late than it already is without a new observation.

## Interview Q&A for the engine

**Why a second backend instead of putting history in Express?**
The board is a 30-second snapshot. History, SQL indexes, and a cache are a different job. Keeping them in Java also matches the Java and SQL modules already taught, and the statistics classes stay easy to unit-test.

**Why JDBC instead of JPA?**
The hot path is a handful of SELECTs with composite indexes. Explicit SQL is what an interviewer can ask you to write on a whiteboard, and `EXPLAIN ANALYZE` talks about those statements directly.

**How do you stop a double poll from doubling the mean?**
Two unique constraints. The run is unique on `(feed_kind, snapshot_hash)`. The observation is unique on `observation_key`, which includes the feed timestamp (or the demo service date), trip, stop and sequence. The second insert is a no-op.

**Why nearest-rank percentiles?**
They are easy to defend: sort, pick a rank, done. Linear interpolation looks smoother and is harder to recompute by hand in an interview.

**Why Wilson instead of \(\hat{p} \pm 1.96\sqrt{\hat{p}(1-\hat{p})/n}\)?**
The normal interval can fall outside \([0,1]\) and is poor when \(n\) is small or the on-time rate is near 0 or 1. Wilson stays inside the unit interval.

**Why fall back when \(n\) is small?**
A p95 from four observations is false precision. The API still returns the sample, but `confidence` and `fallbackLevel` say how far we had to widen the bucket.

**What happens if Redis dies?**
The cache client catches the error, increments `transit.cache.fallbacks`, and the service reads PostgreSQL. The Testcontainers test stops Redis and still expects HTTP 200.

**Why label demo history `SIMULATED`?**
The timetable is real. The delays are generated. Calling them live would be dishonest in a demo, and a recruiter should see the same banner idea as the TypeScript board.

**How would you scale past route 115?**
Keep one national poller, partition `delay_observation` by route, and keep the same indexes. The expensive part is still the national GTFS-RT payload, which should be fetched once, not once per browser.
