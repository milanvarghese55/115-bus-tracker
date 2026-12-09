import { useEffect, useState } from "react";
import type { CallStatus, DeparturesResponse, MetaResponse, StopDto } from "../../shared/api.ts";
import { formatClock, formatDelay, formatDueIn } from "../../shared/time.ts";
import { getDepartures, getMeta } from "./api.ts";
import { MapView } from "./MapView.tsx";

const STATUS_LABEL: Record<CallStatus, string> = {
  "on-time": "On time",
  early: "Early",
  delayed: "Delayed",
  cancelled: "Cancelled",
  skipped: "Skipped",
};

const STORAGE_KEY = "route-115-selection";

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

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getMeta(controller.signal)
      .then((next) => {
        const saved = readSaved();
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
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setMetaError("The timetable could not be loaded.");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!stopId) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ stopId, directionId }));
    } catch {
      // Private browsing can block storage. The board still works.
    }
  }, [stopId, directionId]);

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

  const stops = meta?.stops[directionId] ?? [];
  const lines = (meta?.routeLines ?? []).filter((line) => line.directionId === directionId);

  function chooseDirection(next: string) {
    if (!meta) return;
    const current = findStop(meta, stopId);
    const options = meta.stops[next] ?? [];
    const match = options.find((stop) => stop.displayName === current?.displayName) ?? options[0];
    setDirectionId(next);
    if (match) setStopId(match.stopId);
  }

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
                Via Kilcock and Maynooth University. Variants 115C and 115X are included.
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
          </div>
        )}

        <div className="layout">
          <section className="board" aria-live="polite">
            {boardError && <p className="error">{boardError}</p>}
            {!board && !boardError && <p className="loading">Loading departures…</p>}
            {board && board.departures.length === 0 && (
              <p className="empty">No more buses at this stop in the next 20 hours.</p>
            )}
            {board && board.departures[0] && <Hero departure={board.departures[0]} now={now} />}
            {board && board.departures.length > 1 && (
              <ol className="later">
                {board.departures.slice(1).map((departure) => (
                  <li key={`${departure.tripId}-${departure.stopSequence}`}>
                    <DepartureRow departure={departure} now={now} />
                  </li>
                ))}
              </ol>
            )}
            <p className="updated">
              {refreshing ? "Refreshing…" : `Updated ${formatAge(board?.generatedAt ?? null, now)}`}
              <span> · every 30 seconds</span>
            </p>
          </section>
          <aside className="map-card">
            <div className="map-heading">
              <h2>On the road</h2>
              <p>Stops on this direction, and buses from the realtime feed.</p>
            </div>
            {meta && (
              <MapView
                lines={lines}
                stops={stops}
                vehicles={board?.vehicles ?? []}
                selectedStopId={stopId}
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
}: {
  departure: DeparturesResponse["departures"][number];
  now: number;
}) {
  const blocked = departure.status === "cancelled" || departure.status === "skipped";
  const due = formatDueIn(new Date(departure.expected), new Date(now));
  const delay = formatDelay(departure.delaySeconds);
  return (
    <article className={`hero status-${departure.status}`}>
      <p className="kicker">{departure.kind === "arrival" ? "Next arrival" : "Next departure"}</p>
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
      <p className={`pill status-${departure.status}`}>{STATUS_LABEL[departure.status]}</p>
    </article>
  );
}

function DepartureRow({
  departure,
  now,
}: {
  departure: DeparturesResponse["departures"][number];
  now: number;
}) {
  const blocked = departure.status === "cancelled" || departure.status === "skipped";
  const due = formatDueIn(new Date(departure.expected), new Date(now));
  const delay = formatDelay(departure.delaySeconds);
  const shown = new Date(blocked ? departure.scheduled : departure.expected);
  return (
    <div className={`row status-${departure.status}`}>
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
    </div>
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

function readSaved(): { stopId?: string; directionId?: string } {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { stopId?: string; directionId?: string };
    return parsed ?? {};
  } catch {
    return {};
  }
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
