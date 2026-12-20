import type { CallStatus, DepartureDto, TripStopDto } from "./api.ts";

export const ROUTE_VARIANTS = ["115", "115C", "115X"] as const;
export type RouteVariant = (typeof ROUTE_VARIANTS)[number];

const INBOUND_DESTINATIONS = ["Maynooth University", "S O'Casey Br", "Connolly Station"];
const OUTBOUND_DESTINATIONS = ["Enfield", "Mullingar Stn"];

export function isRouteVariant(value: string): value is RouteVariant {
  return (ROUTE_VARIANTS as readonly string[]).includes(value);
}

/** Keep buses whose route badge is still switched on. An empty filter shows nothing. */
export function filterByRoutes<T extends { routeShortName: string }>(
  items: T[],
  enabled: readonly string[],
): T[] {
  const allowed = new Set(enabled);
  return items.filter((item) => allowed.has(item.routeShortName));
}

export function countByRoute(items: { routeShortName: string }[]): Record<RouteVariant, number> {
  const counts: Record<RouteVariant, number> = { "115": 0, "115C": 0, "115X": 0 };
  for (const item of items) {
    if (isRouteVariant(item.routeShortName)) counts[item.routeShortName] += 1;
  }
  return counts;
}

export function remainingStops<T extends { stopSequence: number }>(
  stops: T[],
  boardingSequence: number,
): T[] {
  return stops.filter((stop) => stop.stopSequence > boardingSequence);
}

/**
 * Pick a commuter destination further along this trip.
 * Inbound prefers Maynooth University, then Dublin. Outbound prefers Enfield.
 */
export function defaultDestinationStopId(
  stops: { stopId: string; name: string; stopSequence: number }[],
  boardingSequence: number,
  directionId: string,
): string | null {
  const remaining = remainingStops(stops, boardingSequence);
  if (remaining.length === 0) return null;
  const preferred = directionId === "1" ? INBOUND_DESTINATIONS : OUTBOUND_DESTINATIONS;
  for (const name of preferred) {
    const match = remaining.find((stop) => stop.name === name);
    if (match) return match.stopId;
  }
  return remaining[remaining.length - 1].stopId;
}

export type DestinationEta = {
  destination: TripStopDto;
  arrival: string;
  durationSeconds: number;
  durationMinutes: number;
};

/**
 * Arrival at the chosen stop, and how long the ride lasts from the boarding
 * stop's expected departure. Skipped or cancelled destinations have no ETA.
 */
export function destinationEta(
  stops: TripStopDto[],
  boardingStopId: string,
  destinationStopId: string,
): DestinationEta | null {
  const boarding = stops.find(
    (stop) => stop.stopId === boardingStopId && stop.phase === "boarding",
  );
  const destination = stops.find((stop) => stop.stopId === destinationStopId);
  if (!boarding || !destination) return null;
  if (destination.stopSequence <= boarding.stopSequence) return null;
  if (destination.status === "cancelled" || destination.status === "skipped") return null;
  if (boarding.status === "cancelled" || boarding.status === "skipped") return null;

  const durationSeconds = Math.max(
    0,
    Math.round(
      (new Date(destination.expected).getTime() - new Date(boarding.expected).getTime()) / 1000,
    ),
  );
  return {
    destination,
    arrival: destination.expected,
    durationSeconds,
    durationMinutes: Math.round(durationSeconds / 60),
  };
}

export function formatDuration(totalSeconds: number): string {
  const minutes = Math.max(0, Math.round(totalSeconds / 60));
  if (minutes < 60) return minutes === 1 ? "1 min" : `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourLabel = hours === 1 ? "1 hr" : `${hours} hr`;
  return rest === 0 ? hourLabel : `${hourLabel} ${rest} min`;
}

export function firstRideable(departures: DepartureDto[]): DepartureDto | undefined {
  return departures.find(
    (departure) => departure.status !== "cancelled" && departure.status !== "skipped",
  );
}

export function isBlocked(status: CallStatus): boolean {
  return status === "cancelled" || status === "skipped";
}
