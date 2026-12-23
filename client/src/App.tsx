import { useEffect, useMemo, useState } from "react";
import type {
  CallStatus,
  DepartureDto,
  DeparturesResponse,
  MetaResponse,
  StopDto,
  TripResponse,
} from "../../shared/api.ts";
import type {
  EngineBoard,
  EngineDistribution,
  EngineReliability,
  EngineStatus,
} from "../../shared/engine.ts";
import { ROUTE_VARIANTS, countByRoute, filterByRoutes, isBlocked } from "../../shared/journey.ts";
import { formatClock, formatDelay, formatDueIn } from "../../shared/time.ts";
import { getDepartures, getMeta, getTrip } from "./api.ts";
import {
  getEngineBoard,
  getEngineDistribution,
  getEngineReliability,
  getEngineStatus,
} from "./engineApi.ts";
import { MapView } from "./MapView.tsx";
import { ReliabilityPanel } from "./ReliabilityPanel.tsx";
import {
  defaultFavourites,
  readEnabledRoutes,
  readFavourites,
  readSavedSelection,
  sameFavourite,
  writeEnabledRoutes,
  writeFavourites,
  writeSavedSelection,
  type FavouriteStop,
} from "./storage.ts";
import { TripTimeline } from "./TripTimeline.tsx";

const STATUS_LABEL: Record<CallStatus, string> = {
  "on-time": "On time",
  early: "Early",
  delayed: "Delayed",
  cancelled: "Cancelled",
  skipped: "Skipped",
};

const FEATURED_ORDER = [
  "Enfield",
  "Kilcock",
  "Maynooth University",
  "S O'Casey Br",
  "Connolly Station",
  "Heuston Station",
  "Mullingar Stn",
];

function featuredRank(name: string): number {
  const index = FEATURED_ORDER.indexOf(name);
  return index === -1 ? FEATURED_ORDER.length : index;
}

export function App() {
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [directionId, setDirectionId] = useState("1");
  const [stopId, setStopId] = useState("");
  const [board, setBoard] = useState<DeparturesResponse | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [enabledRoutes, setEnabledRoutes] = useState<string[]>(() => {
    const stored = readEnabledRoutes();
    return stored && stored.length > 0 ? stored : [...ROUTE_VARIANTS];
  });
  const [favourites, setFavourites] = useState<FavouriteStop[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [trip, setTrip] = useState<TripResponse | null>(null);
  const [tripError, setTripError] = useState<string | null>(null);
  const [destinationStopId, setDestinationStopId] = useState("");
  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [engineBoard, setEngineBoard] = useState<EngineBoard | null>(null);
  const [engineDistribution, setEngineDistribution] = useState<EngineDistribution | null>(null);
  const [engineReliability, setEngineReliability] = useState<EngineReliability | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getMeta(controller.signal)
      .then((next) => {
        const saved = readSavedSelection();
        const direction =
          saved.directionId === "0" || saved.directionId === "1"
            ? saved.directionId
            : next.defaultDirectionId;
        const options = next.stops[direction] ?? [];
        const stop = options.some((item) => item.stopId === saved.stopId)
          ? (saved.stopId as string)
          : next.defaultStopId;
        setDirectionId(direction);
        setStopId(stop);
        setMeta(next);
        const stored = readFavourites();
        setFavourites(stored && stored.length > 0 ? stored : defaultFavourites(next));
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setMetaError("The timetable could not be loaded.");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!stopId) return;
    writeSavedSelection(stopId, directionId);
  }, [stopId, directionId]);

  useEffect(() => {
    writeEnabledRoutes(enabledRoutes);
  }, [enabledRoutes]);

  useEffect(() => {
    if (favourites.length === 0) return;
    writeFavourites(favourites);
  }, [favourites]);

  useEffect(() => {
    if (!stopId) return;
    const controller = new AbortController();
    let cancelled = false;

    const load = async () => {
      setRefreshing(true);
      try {
        const next = await getDepartures(stopId, directionId, controller.signal);
        if (!cancelled) {
          setBoard(next);
          setBoardError(null);
        }
      } catch (error) {
        if (cancelled || (error instanceof DOMException && error.name === "AbortError")) return;
        if (!cancelled) setBoardError("Departures could not be refreshed.");
      } finally {
        if (!cancelled) setRefreshing(false);
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [stopId, directionId]);

  useEffect(() => {
    if (!stopId) return;
    const controller = new AbortController();
    let cancelled = false;

    const loadEngine = async () => {
      const status = await getEngineStatus(controller.signal);
      if (cancelled) return;
      if (!status) {
        setEngineStatus(null);
        setEngineBoard(null);
        setEngineDistribution(null);
        setEngineReliability(null);
        return;
      }
      const [boardNext, distribution, reliability] = await Promise.all([
        getEngineBoard(stopId, directionId, controller.signal),
        getEngineDistribution(stopId, directionId, controller.signal),
        getEngineReliability(directionId, controller.signal),
      ]);
      if (cancelled) return;
      setEngineStatus(status);
      setEngineBoard(boardNext);
      setEngineDistribution(distribution);
      setEngineReliability(reliability);
    };

    void loadEngine().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") return;
    });
    const timer = window.setInterval(() => {
      void loadEngine().catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
      });
    }, 30_000);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [stopId, directionId]);

  const visibleDepartures = useMemo(
    () => filterByRoutes(board?.departures ?? [], enabledRoutes),
    [board, enabledRoutes],
  );
  const routeCounts = useMemo(() => countByRoute(board?.departures ?? []), [board]);
  const selectedDeparture =
    visibleDepartures.find((departure) => departure.tripId === selectedTripId) ?? null;

  useEffect(() => {
    setSelectedTripId(null);
    setTrip(null);
    setDestinationStopId("");
  }, [stopId, directionId]);

  useEffect(() => {
    if (selectedTripId && !selectedDeparture) {
      setSelectedTripId(null);
      setTrip(null);
    }
  }, [selectedTripId, selectedDeparture]);

  useEffect(() => {
    if (!selectedDeparture || !stopId) {
      setTrip(null);
      return;
    }
    const controller = new AbortController();
    getTrip(selectedDeparture.tripId, stopId, selectedDeparture.serviceDate, controller.signal)
      .then((next) => {
        setTrip(next);
        setTripError(null);
        setDestinationStopId((current) => {
          const stillValid = next.stops.some(
            (stop) => stop.stopId === current && stop.phase === "upcoming",
          );
          return stillValid ? current : (next.defaultDestinationStopId ?? "");
        });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setTripError("The journey timeline could not be loaded.");
      });
    return () => controller.abort();
  }, [selectedDeparture, stopId]);

  const stops = meta?.stops[directionId] ?? [];
  const lines = (meta?.routeLines ?? []).filter((line) => line.directionId === directionId);
  const visibleVehicles = filterByRoutes(
    (board?.vehicles ?? []).map((vehicle) => ({
      ...vehicle,
      routeShortName: vehicle.routeShortName ?? "115",
    })),
    enabledRoutes,
  );
  const currentFavourite = { stopId, directionId };
  const isFavourite = favourites.some((item) => sameFavourite(item, currentFavourite));

  function chooseDirection(next: string) {
    if (!meta) return;
    const current = findStop(meta, stopId);
    const options = meta.stops[next] ?? [];
    const match = options.find((stop) => stop.displayName === current?.displayName) ?? options[0];
    setDirectionId(next);
    if (match) setStopId(match.stopId);
  }

  function chooseFavourite(favourite: FavouriteStop) {
    setDirectionId(favourite.directionId);
    setStopId(favourite.stopId);
  }

  function toggleFavourite() {
    setFavourites((current) => {
      if (current.some((item) => sameFavourite(item, currentFavourite))) {
        return current.filter((item) => !sameFavourite(item, currentFavourite));
      }
      return [...current, currentFavourite];
    });
  }

  function toggleRoute(route: string) {
    setEnabledRoutes((current) => {
      if (current.includes(route)) {
        const next = current.filter((item) => item !== route);
        return next.length === 0 ? current : next;
      }
      return [...current, route];
    });
  }

  function selectTrip(tripId: string) {
    setSelectedTripId((current) => (current === tripId ? current : tripId));
  }

  const hiddenCount = (board?.departures.length ?? 0) - visibleDepartures.length;

  return (
    <>
      <StatusBanner meta={meta} board={board} />
      <main className="wrap">
        <header className="top">
          <div className="lockup">
            <div className="route-badge" aria-hidden="true">
              115
            </div>
            <div>
              <p className="eyebrow">Bus Éireann</p>
              <h1>Enfield to Dublin</h1>
              <p className="lede">
                Via Kilcock and Maynooth University. Filter 115, 115C and 115X, then tap a bus for
                the full journey.
              </p>
            </div>
          </div>
          <ModePill meta={meta} board={board} />
        </header>

        {metaError && <p className="error">{metaError}</p>}

        {meta && (
          <div className="controls">
            <div className="directions" role="group" aria-label="Direction">
              {meta.directions.map((direction) => (
                <button
                  key={direction.id}
                  type="button"
                  aria-pressed={direction.id === directionId}
                  onClick={() => chooseDirection(direction.id)}
                >
                  <strong>{direction.label}</strong>
                  <span>{direction.hint}</span>
                </button>
              ))}
            </div>
            <label className="stop-picker">
              <span>Stop</span>
              <select value={stopId} onChange={(event) => setStopId(event.target.value)}>
                <optgroup label="Key stops">
                  {stops
                    .filter((stop) => stop.featured)
                    .slice()
                    .sort((a, b) => featuredRank(a.name) - featuredRank(b.name))
                    .map((stop) => (
                      <option key={stop.stopId} value={stop.stopId}>
                        {stop.displayName}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="All stops">
                  {stops
                    .filter((stop) => !stop.featured)
                    .map((stop) => (
                      <option key={stop.stopId} value={stop.stopId}>
                        {stop.displayName}
                      </option>
                    ))}
                </optgroup>
              </select>
            </label>

            <div className="favourites">
              <div className="favourites-head">
                <span>Favourite stops</span>
                <button type="button" className="text-button" onClick={toggleFavourite}>
                  {isFavourite ? "Remove favourite" : "Save this stop"}
                </button>
              </div>
              <div className="favourite-row">
                {favourites.map((favourite) => {
                  const stop = findStop(meta, favourite.stopId);
                  const active = sameFavourite(favourite, currentFavourite);
                  return (
                    <button
                      key={`${favourite.stopId}-${favourite.directionId}`}
                      type="button"
                      className={active ? "chip active" : "chip"}
                      aria-pressed={active}
                      onClick={() => chooseFavourite(favourite)}
                    >
                      {stop?.displayName ?? "Saved stop"}
                      <small>{favourite.directionId === "1" ? "to Dublin" : "to Mullingar"}</small>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="route-filters" role="group" aria-label="Route variants">
              {ROUTE_VARIANTS.map((route) => {
                const on = enabledRoutes.includes(route);
                return (
                  <button
                    key={route}
                    type="button"
                    className={`route-toggle route-${route}${on ? " on" : ""}`}
                    aria-pressed={on}
                    onClick={() => toggleRoute(route)}
                  >
                    <span className={`route-chip route-${route}`}>{route}</span>
                    <strong>{routeCounts[route]}</strong>
                    <span>{on ? (routeCounts[route] === 1 ? "bus" : "buses") : "off"}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="layout">
          <section className="board" aria-live="polite">
            {boardError && <p className="error">{boardError}</p>}
            {!board && !boardError && <p className="loading">Loading departures…</p>}
            {board && board.departures.length === 0 && (
              <p className="empty">No more buses at this stop in the next 20 hours.</p>
            )}
            {board && board.departures.length > 0 && visibleDepartures.length === 0 && (
              <p className="empty">
                No buses match the selected routes. Turn a variant back on to see departures.
              </p>
            )}
            {visibleDepartures[0] && (
              <Hero
                departure={visibleDepartures[0]}
                now={now}
                selected={visibleDepartures[0].tripId === selectedTripId}
                onSelect={() => selectTrip(visibleDepartures[0].tripId)}
                engineRow={
                  engineBoard?.departures.find(
                    (row) => row.tripId === visibleDepartures[0].tripId,
                  ) ?? engineBoard?.departures[0]
                }
              />
            )}
            {engineStatus && (
              <ReliabilityPanel
                status={engineStatus}
                distribution={engineDistribution}
                board={engineBoard}
                reliability={engineReliability}
              />
            )}
            {trip && selectedTripId === visibleDepartures[0]?.tripId && (
              <TripTimeline
                trip={trip}
                destinationStopId={destinationStopId || trip.defaultDestinationStopId || ""}
                onDestinationChange={setDestinationStopId}
                onClose={() => {
                  setSelectedTripId(null);
                  setTrip(null);
                }}
              />
            )}
            {visibleDepartures.length > 1 && (
              <ol className="later">
                {visibleDepartures.slice(1).map((departure) => (
                  <li key={`${departure.tripId}-${departure.stopSequence}`}>
                    <DepartureRow
                      departure={departure}
                      now={now}
                      selected={departure.tripId === selectedTripId}
                      onSelect={() => selectTrip(departure.tripId)}
                    />
                    {trip && selectedTripId === departure.tripId && (
                      <TripTimeline
                        trip={trip}
                        destinationStopId={destinationStopId || trip.defaultDestinationStopId || ""}
                        onDestinationChange={setDestinationStopId}
                        onClose={() => {
                          setSelectedTripId(null);
                          setTrip(null);
                        }}
                      />
                    )}
                  </li>
                ))}
              </ol>
            )}
            {hiddenCount > 0 && visibleDepartures.length > 0 && (
              <p className="filter-note">
                {hiddenCount} {hiddenCount === 1 ? "bus is" : "buses are"} hidden by the route
                filters.
              </p>
            )}
            {tripError && <p className="error">{tripError}</p>}
            <p className="updated">
              {refreshing ? "Refreshing…" : `Updated ${formatAge(board?.generatedAt ?? null, now)}`}
              <span> · every 30 seconds</span>
            </p>
          </section>
          <aside className="map-card">
            <div className="map-heading">
              <h2>On the road</h2>
              <p>Tap a bus on the board or the map to follow that journey.</p>
            </div>
            {meta && (
              <MapView
                lines={lines}
                stops={stops}
                vehicles={visibleVehicles}
                selectedStopId={stopId}
                selectedTripId={selectedTripId}
                onSelectVehicle={selectTrip}
              />
            )}
          </aside>
        </div>

        <footer>
          <p>
            Timetable {formatFeedDate(meta?.feedStartDate)} – {formatFeedDate(meta?.feedEndDate)} ·{" "}
            {meta?.agencyName ?? "Bus Éireann"}
            {meta?.timetable === "refreshed"
              ? " · refreshed from the NTA"
              : " · bundled NTA extract"}
          </p>
          <p>
            GTFS and GTFS-Realtime © National Transport Authority, licensed under CC BY 4.0. Map
            data © OpenStreetMap contributors. This project is not affiliated with the NTA,
            Transport for Ireland or Bus Éireann.
          </p>
        </footer>
      </main>
    </>
  );
}

function Hero({
  departure,
  now,
  selected,
  onSelect,
  engineRow,
}: {
  departure: DepartureDto;
  now: number;
  selected: boolean;
  onSelect: () => void;
  engineRow?: EngineBoard["departures"][number];
}) {
  const blocked = isBlocked(departure.status);
  const due = formatDueIn(new Date(departure.expected), new Date(now));
  const delay = formatDelay(departure.delaySeconds);
  return (
    <button
      type="button"
      className={`hero status-${departure.status}${selected ? " selected" : ""}`}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <p className="kicker">{departure.kind === "arrival" ? "Next arrival" : "Next bus"}</p>
      <p className="due">{blocked ? STATUS_LABEL[departure.status] : due.label}</p>
      <h2>
        <span className={`route-chip route-${departure.routeShortName}`}>
          {departure.routeShortName}
        </span>
        to {departure.headsign}
      </h2>
      <p className="clocks">
        <span>
          <span className="clock-label">Scheduled</span>
          {formatClock(new Date(departure.scheduled))}
        </span>
        <span>
          <span className="clock-label">Expected</span>
          {blocked ? "—" : formatClock(new Date(departure.expected))}
        </span>
        {delay && !blocked && <span className="delay-chip">{delay}</span>}
      </p>
      {engineRow && !blocked && (
        <p className="hero-band">
          Arrival window {formatClock(new Date(engineRow.etaP50))}–
          {formatClock(new Date(engineRow.etaP90))}
          <span> · p95 {formatClock(new Date(engineRow.etaP95))}</span>
        </p>
      )}
      <p className={`pill status-${departure.status}`}>{STATUS_LABEL[departure.status]}</p>
      <p className="hero-hint">Tap for the stop-by-stop journey</p>
    </button>
  );
}

function DepartureRow({
  departure,
  now,
  selected,
  onSelect,
}: {
  departure: DepartureDto;
  now: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const blocked = isBlocked(departure.status);
  const due = formatDueIn(new Date(departure.expected), new Date(now));
  const delay = formatDelay(departure.delaySeconds);
  const shown = new Date(blocked ? departure.scheduled : departure.expected);
  return (
    <button
      type="button"
      className={`row status-${departure.status}${selected ? " selected" : ""}`}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <div className="row-when">
        <strong>{formatClock(shown)}</strong>
        <span>{blocked ? STATUS_LABEL[departure.status] : (delay ?? "On time")}</span>
      </div>
      <div className="row-where">
        <strong>
          <span className={`route-chip route-${departure.routeShortName}`}>
            {departure.routeShortName}
          </span>
          {departure.headsign}
        </strong>
        <span>
          {departure.kind === "arrival" ? "Arrives" : "Departs"} · scheduled{" "}
          {formatClock(new Date(departure.scheduled))}
        </span>
      </div>
      <div className="row-due">
        <span className={`pill status-${departure.status}`}>
          {blocked ? STATUS_LABEL[departure.status] : due.label}
        </span>
      </div>
    </button>
  );
}

function StatusBanner({
  meta,
  board,
}: {
  meta: MetaResponse | null;
  board: DeparturesResponse | null;
}) {
  const realtime = board?.realtime ?? meta?.realtime;
  if (realtime === "sample" || meta?.mode === "demo") {
    return (
      <div className="banner demo" role="status">
        <strong>Demo data.</strong> Real route 115 timetable, with a sample realtime snapshot. Set
        NTA_API_KEY for the live feed.
      </div>
    );
  }
  if (realtime === "unavailable" || board?.realtimeError || meta?.realtimeError) {
    return (
      <div className="banner problem" role="status">
        <strong>Live feed unavailable.</strong> {board?.realtimeError || meta?.realtimeError}{" "}
        Showing the timetable only.
      </div>
    );
  }
  if (meta?.refreshError) {
    return (
      <div className="banner problem" role="status">
        <strong>Timetable refresh failed.</strong> {meta.refreshError}
      </div>
    );
  }
  return null;
}

function ModePill({
  meta,
  board,
}: {
  meta: MetaResponse | null;
  board: DeparturesResponse | null;
}) {
  const realtime = board?.realtime ?? meta?.realtime ?? "sample";
  const label =
    realtime === "sample"
      ? "Demo"
      : realtime === "live"
        ? "Live"
        : realtime === "connecting"
          ? "Connecting"
          : "Offline";
  return <p className={`mode mode-${realtime}`}>{label}</p>;
}

function findStop(meta: MetaResponse, stopId: string): StopDto | undefined {
  return Object.values(meta.stops)
    .flat()
    .find((stop) => stop.stopId === stopId);
}

function formatAge(iso: string | null, now: number): string {
  if (!iso) return "just now";
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  return minutes === 1 ? "1 min ago" : `${minutes} min ago`;
}

function formatFeedDate(ymd: string | undefined): string {
  if (!ymd || ymd.length !== 8) return "—";
  const date = new Date(
    Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8))),
  );
  return new Intl.DateTimeFormat("en-IE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
