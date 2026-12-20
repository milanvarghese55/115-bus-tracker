import type { TripResponse, TripStopDto } from "../../shared/api.ts";
import { defaultDestinationStopId } from "../../shared/journey.ts";
import { toStopDto } from "./gtfs/labels.ts";
import { scheduledCalls, scheduledTripCalls } from "./gtfs/departures.ts";
import { applyTripUpdates, type TimedCall } from "./realtime/apply.ts";
import { resolveFeed, realtimeState, type BoardSource } from "./board.ts";

export function buildTrip(
  source: BoardSource,
  query: {
    tripId: string;
    stopId: string;
    serviceDate: string;
    now?: Date;
  },
): TripResponse | null {
  const now = query.now ?? new Date();
  const trip = source.dataset.trips.get(query.tripId);
  if (!trip) return null;
  if (!/^\d{8}$/.test(query.serviceDate)) return null;

  const tripStops = source.dataset.stopTimesByTrip.get(query.tripId) ?? [];
  const boarding = tripStops.find((stopTime) => stopTime.stopId === query.stopId);
  if (!boarding) return null;

  const scheduledAtStop = scheduledCalls(source.dataset, {
    stopId: query.stopId,
    directionId: trip.directionId,
    now,
  }).slice(0, 40);
  const feed = resolveFeed(source, scheduledAtStop, now);
  const calls = scheduledTripCalls(
    source.dataset,
    query.tripId,
    query.serviceDate,
    boarding.stopSequence,
  );
  if (calls.length === 0) return null;

  const timed = applyTripUpdates(calls, feed.updates, source.dataset);
  const route = source.dataset.routes.get(trip.routeId);
  const stops = timed.map((call) => toTripStop(call, boarding.stopSequence));

  return {
    mode: source.mode,
    realtime: realtimeState(source),
    generatedAt: now.toISOString(),
    tripId: trip.tripId,
    routeShortName: route?.shortName ?? "",
    routeLongName: route?.longName ?? "",
    headsign: trip.headsign,
    directionId: trip.directionId,
    serviceDate: query.serviceDate,
    boardingStopId: query.stopId,
    boardingSequence: boarding.stopSequence,
    defaultDestinationStopId: defaultDestinationStopId(
      stops.map((stop) => ({
        stopId: stop.stopId,
        name: stop.name,
        stopSequence: stop.stopSequence,
      })),
      boarding.stopSequence,
      trip.directionId,
    ),
    stops,
  };
}

function toTripStop(call: TimedCall, boardingSequence: number): TripStopDto {
  const dto = toStopDto(call.stop);
  const phase =
    call.stopSequence === boardingSequence
      ? "boarding"
      : call.stopSequence < boardingSequence
        ? "passed"
        : "upcoming";
  return {
    stopId: dto.stopId,
    name: dto.name,
    displayName: dto.displayName,
    stopSequence: call.stopSequence,
    scheduled: call.scheduled.toISOString(),
    expected: call.expected.toISOString(),
    delaySeconds: call.delaySeconds,
    status: call.status,
    kind: call.kind,
    phase,
  };
}
