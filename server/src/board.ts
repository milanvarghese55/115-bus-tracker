import type {
  DeparturesResponse,
  DepartureDto,
  MetaResponse,
  VehicleDto,
} from "../../shared/api.ts";
import { DIRECTIONS, defaultSelection, toStopDto } from "./gtfs/labels.ts";
import { scheduledCalls } from "./gtfs/departures.ts";
import { applyTripUpdates, type TimedCall } from "./realtime/apply.ts";
import { synthesizeDemoFeed } from "./realtime/demo.ts";
import type { FeedMessage, TripUpdate, VehiclePosition } from "./realtime/types.ts";
import type { GtfsDataset } from "./gtfs/dataset.ts";

const LIMIT = 24;
const PAST_MS = 30_000;
const CANCELLED_KEEP_MS = 15 * 60 * 1000;

export type BoardSource = {
  mode: "demo" | "live";
  timetable: "bundled" | "refreshed";
  dataset: GtfsDataset;
  snapshot: FeedMessage;
  tripUpdates: TripUpdate[];
  vehicles: VehiclePosition[];
  realtimeAt: Date | null;
  realtimeError: string | null;
  refreshError: string | null;
  refreshedAt: Date | null;
};

export function buildMeta(source: BoardSource): MetaResponse {
  const selection = defaultSelection(source.dataset);
  const stops: MetaResponse["stops"] = {};
  for (const [directionId, list] of source.dataset.stopsByDirection) {
    stops[directionId] = list.map(toStopDto);
  }
  return {
    mode: source.mode,
    timetable: source.timetable,
    realtime: realtimeState(source),
    realtimeError: source.realtimeError,
    refreshError: source.refreshError,
    agencyName: source.dataset.agencyName,
    timezone: source.dataset.timezone,
    feedVersion: source.dataset.feedVersion,
    feedStartDate: source.dataset.feedStartDate,
    feedEndDate: source.dataset.feedEndDate,
    defaultStopId: selection.stopId,
    defaultDirectionId: selection.directionId,
    directions: DIRECTIONS.map((direction) => ({ ...direction })),
    stops,
    routeLines: source.dataset.routeLines.map((line) => ({
      routeShortName: line.routeShortName,
      directionId: line.directionId,
      points: line.points,
    })),
    refreshedAt: source.refreshedAt?.toISOString() ?? null,
  };
}

export function buildBoard(
  source: BoardSource,
  stopId: string,
  directionId: string,
  now = new Date(),
): DeparturesResponse | null {
  const stop = source.dataset.stops.get(stopId);
  if (!stop || (directionId !== "0" && directionId !== "1")) return null;

  const scheduled = scheduledCalls(source.dataset, { stopId, directionId, now }).slice(0, 40);
  const { updates, vehicles } = resolveFeed(source, scheduled, now);

  const departures = applyTripUpdates(scheduled, updates, source.dataset)
    .filter((call) => keepCall(call, now))
    .sort(
      (a, b) =>
        a.expected.getTime() - b.expected.getTime() ||
        a.scheduled.getTime() - b.scheduled.getTime(),
    )
    .slice(0, LIMIT)
    .map(toDeparture);

  return {
    mode: source.mode,
    realtime: realtimeState(source),
    realtimeError: source.realtimeError,
    generatedAt: now.toISOString(),
    realtimeAt:
      source.mode === "demo" ? now.toISOString() : (source.realtimeAt?.toISOString() ?? null),
    stop: toStopDto(stop),
    directionId,
    departures,
    vehicles: vehicles.map((vehicle) => toVehicle(source.dataset, vehicle)),
  };
}

export function realtimeState(source: BoardSource): MetaResponse["realtime"] {
  if (source.mode === "demo") return "sample";
  if (!source.realtimeAt) return source.realtimeError ? "unavailable" : "connecting";
  return "live";
}

function keepCall(call: TimedCall, now: Date): boolean {
  if (call.status === "cancelled" || call.status === "skipped") {
    return now.getTime() - call.scheduled.getTime() <= CANCELLED_KEEP_MS;
  }
  return call.expected.getTime() >= now.getTime() - PAST_MS;
}

function toDeparture(call: TimedCall): DepartureDto {
  return {
    tripId: call.trip.tripId,
    routeShortName: call.route.shortName,
    routeLongName: call.route.longName,
    headsign: call.trip.headsign,
    kind: call.kind,
    scheduled: call.scheduled.toISOString(),
    expected: call.expected.toISOString(),
    delaySeconds: call.delaySeconds,
    status: call.status,
    stopSequence: call.stopSequence,
    serviceDate: call.serviceDate,
  };
}

/**
 * Demo mode copies a sample delay pattern onto the next buses at this stop.
 * Live mode returns the cached national feed, already filtered to route 115.
 */
export function resolveFeed(
  source: BoardSource,
  scheduled: ReturnType<typeof scheduledCalls>,
  now: Date,
): { updates: BoardSource["tripUpdates"]; vehicles: BoardSource["vehicles"] } {
  if (source.mode !== "demo") {
    return { updates: source.tripUpdates, vehicles: source.vehicles };
  }
  // Decorate the next buses, not ones that left during the lookback window,
  // so a delay or cancellation is actually on screen.
  const upcoming = scheduled.filter((call) => call.scheduled.getTime() >= now.getTime() - 60_000);
  const feed = synthesizeDemoFeed(
    upcoming.length > 0 ? upcoming : scheduled,
    source.snapshot,
    source.dataset,
    now,
  );
  return { updates: feed.tripUpdates, vehicles: feed.vehicles };
}

function toVehicle(dataset: GtfsDataset, vehicle: VehiclePosition): VehicleDto {
  const trip = vehicle.tripId ? dataset.trips.get(vehicle.tripId) : undefined;
  const route = trip
    ? dataset.routes.get(trip.routeId)
    : vehicle.routeId
      ? dataset.routes.get(vehicle.routeId)
      : undefined;
  return {
    id: vehicle.id,
    latitude: vehicle.latitude,
    longitude: vehicle.longitude,
    bearing: vehicle.bearing,
    label: vehicle.label ?? route?.shortName,
    routeShortName: route?.shortName,
    headsign: trip?.headsign,
    tripId: vehicle.tripId,
  };
}
