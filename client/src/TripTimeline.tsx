import { useEffect, useRef, useState } from "react";
import type { CallStatus, TripResponse, TripStopDto } from "../../shared/api.ts";
import type { EngineEta } from "../../shared/engine.ts";
import { destinationEta, formatDuration, remainingStops } from "../../shared/journey.ts";
import { formatClock, formatDelay } from "../../shared/time.ts";
import { getEngineEta } from "./engineApi.ts";

const STATUS_LABEL: Record<CallStatus, string> = {
  "on-time": "On time",
  early: "Early",
  delayed: "Delayed",
  cancelled: "Cancelled",
  skipped: "Skipped",
};

type Props = {
  trip: TripResponse;
  destinationStopId: string;
  onDestinationChange: (stopId: string) => void;
  onClose: () => void;
};

export function TripTimeline({ trip, destinationStopId, onDestinationChange, onClose }: Props) {
  const destinations = remainingStops(trip.stops, trip.boardingSequence);
  const eta = destinationEta(trip.stops, trip.boardingStopId, destinationStopId);
  const destination = trip.stops.find((stop) => stop.stopId === destinationStopId);
  const panel = useRef<HTMLElement>(null);
  const [engineEta, setEngineEta] = useState<EngineEta | null>(null);

  useEffect(() => {
    panel.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [trip.tripId]);

  useEffect(() => {
    if (!destinationStopId) {
      setEngineEta(null);
      return;
    }
    const controller = new AbortController();
    getEngineEta(
      trip.tripId,
      trip.boardingStopId,
      destinationStopId,
      trip.serviceDate,
      controller.signal,
    )
      .then((next) => setEngineEta(next))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setEngineEta(null);
      });
    return () => controller.abort();
  }, [trip.tripId, trip.boardingStopId, trip.serviceDate, destinationStopId]);

  return (
    <section ref={panel} className="timeline" aria-label="Trip timeline">
      <div className="timeline-head">
        <div>
          <p className="kicker">This journey</p>
          <h3>
            <span className={`route-chip route-${trip.routeShortName}`}>{trip.routeShortName}</span>
            to {trip.headsign}
          </h3>
        </div>
        <button type="button" className="text-button" onClick={onClose}>
          Close
        </button>
      </div>

      {destinations.length > 0 && (
        <label className="destination-picker">
          <span>Get off at</span>
          <select
            value={destinationStopId}
            onChange={(event) => onDestinationChange(event.target.value)}
          >
            {destinations.map((stop) => (
              <option key={`${stop.stopId}-${stop.stopSequence}`} value={stop.stopId}>
                {stop.displayName}
              </option>
            ))}
          </select>
        </label>
      )}

      {eta && destination && (
        <div className={`eta-card status-${destination.status}`}>
          <p className="kicker">Estimated arrival</p>
          <p className="eta-time">{formatClock(new Date(eta.arrival))}</p>
          <p className="eta-meta">
            {formatDuration(eta.durationSeconds)} journey · {destination.displayName}
            {formatDelay(destination.delaySeconds)
              ? ` · ${formatDelay(destination.delaySeconds)}`
              : ""}
          </p>
          {engineEta && (
            <p className="eta-meta">
              Engine window {formatClock(new Date(engineEta.etaP50))}–
              {formatClock(new Date(engineEta.etaP90))} · p95{" "}
              {formatClock(new Date(engineEta.etaP95))} · {engineEta.dataLabel} · n=
              {engineEta.sampleSize}
            </p>
          )}
        </div>
      )}
      {destination && (destination.status === "cancelled" || destination.status === "skipped") && (
        <p className="eta-blocked">
          This bus will not serve {destination.displayName} ({STATUS_LABEL[destination.status]}).
        </p>
      )}

      <ol className="timeline-stops">
        {trip.stops.map((stop) => (
          <TimelineStop
            key={`${stop.stopId}-${stop.stopSequence}`}
            stop={stop}
            selectedDestination={stop.stopId === destinationStopId}
          />
        ))}
      </ol>
    </section>
  );
}

function TimelineStop({
  stop,
  selectedDestination,
}: {
  stop: TripStopDto;
  selectedDestination: boolean;
}) {
  const delay = formatDelay(stop.delaySeconds);
  const blocked = stop.status === "cancelled" || stop.status === "skipped";
  return (
    <li
      className={`timeline-stop phase-${stop.phase} status-${stop.status}${
        selectedDestination ? " is-destination" : ""
      }`}
    >
      <span className="timeline-dot" aria-hidden="true" />
      <div className="timeline-body">
        <strong>{stop.displayName}</strong>
        <span>
          {stop.phase === "boarding"
            ? "Boarding stop"
            : stop.phase === "passed"
              ? "Passed"
              : "Upcoming"}
          {stop.kind === "arrival" ? " · arrives" : " · departs"}{" "}
          {formatClock(new Date(blocked ? stop.scheduled : stop.expected))}
          {delay && !blocked ? ` · ${delay}` : ""}
        </span>
      </div>
      <span className={`pill status-${stop.status}`}>{STATUS_LABEL[stop.status]}</span>
    </li>
  );
}
