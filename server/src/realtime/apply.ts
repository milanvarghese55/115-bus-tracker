import { gtfsTimeOnServiceDate } from "../../../shared/time.ts";
import type { GtfsDataset, StopTime } from "../gtfs/dataset.ts";
import type { ScheduledCall } from "../gtfs/departures.ts";
import type { CallStatus } from "../../../shared/api.ts";
import type { StopTimeUpdate, TripUpdate } from "./types.ts";

/** Highlight a bus once it is at least two minutes off the timetable. */
const DELAYED_AFTER_SECONDS = 120;
const EARLY_BEFORE_SECONDS = -60;

export type TimedCall = ScheduledCall & {
  expected: Date;
  delaySeconds: number;
  status: CallStatus;
};

/**
 * Join scheduled calls to GTFS-Realtime trip updates.
 *
 * A delay published for an earlier stop is carried forward until a later stop
 * publishes its own delay or absolute time. That propagation rule is part of
 * the GTFS-Realtime spec: the feed often only bothers to mention the next few
 * stops, not every stop on a long route like the 115.
 */
export function applyTripUpdates(
  calls: ScheduledCall[],
  updates: TripUpdate[],
  dataset: GtfsDataset,
): TimedCall[] {
  const byTrip = new Map(updates.map((update) => [update.tripId, update]));
  return calls.map((call) => applyOne(call, byTrip.get(call.trip.tripId), dataset));
}

export function statusForDelay(
  delaySeconds: number,
  cancelled: boolean,
  skipped: boolean,
): CallStatus {
  if (cancelled) return "cancelled";
  if (skipped) return "skipped";
  if (delaySeconds >= DELAYED_AFTER_SECONDS) return "delayed";
  if (delaySeconds <= EARLY_BEFORE_SECONDS) return "early";
  return "on-time";
}

function applyOne(
  call: ScheduledCall,
  update: TripUpdate | undefined,
  dataset: GtfsDataset,
): TimedCall {
  if (!update) return withDelay(call, 0, "on-time");
  if (update.scheduleRelationship === "CANCELED") return withDelay(call, 0, "cancelled");

  const atStop = update.stopTimeUpdates.find((item) => matchesStop(item, call));
  if (atStop?.scheduleRelationship === "SKIPPED") return withDelay(call, 0, "skipped");

  const direct = atStop ? delayFromUpdate(atStop, call) : null;
  if (direct !== null) return withDelay(call, direct, statusForDelay(direct, false, false));

  const propagated = propagatedDelay(call, update, dataset);
  if (propagated !== null)
    return withDelay(call, propagated, statusForDelay(propagated, false, false));
  return withDelay(call, 0, "on-time");
}

function withDelay(call: ScheduledCall, delaySeconds: number, status: CallStatus): TimedCall {
  return {
    ...call,
    delaySeconds,
    status,
    expected: new Date(call.scheduled.getTime() + delaySeconds * 1000),
  };
}

function matchesStop(update: StopTimeUpdate, call: ScheduledCall): boolean {
  if (update.stopSequence !== undefined && update.stopSequence === call.stopSequence) return true;
  return update.stopId !== undefined && update.stopId === call.stop.stopId;
}

function delayFromUpdate(update: StopTimeUpdate, call: ScheduledCall): number | null {
  const time =
    call.kind === "arrival"
      ? (update.arrivalTime ?? update.departureTime)
      : (update.departureTime ?? update.arrivalTime);
  const delay =
    call.kind === "arrival"
      ? (update.arrivalDelay ?? update.departureDelay)
      : (update.departureDelay ?? update.arrivalDelay);
  if (time !== undefined) return time - Math.round(call.scheduled.getTime() / 1000);
  if (delay !== undefined) return delay;
  return null;
}

function propagatedDelay(
  call: ScheduledCall,
  update: TripUpdate,
  dataset: GtfsDataset,
): number | null {
  const tripStops = dataset.stopTimesByTrip.get(call.trip.tripId) ?? [];
  const earlier = update.stopTimeUpdates
    .filter((item) => sequenceOf(item, tripStops) < call.stopSequence)
    .sort((a, b) => sequenceOf(a, tripStops) - sequenceOf(b, tripStops));

  let carried: number | null = null;
  for (const item of earlier) {
    if (item.scheduleRelationship === "SKIPPED") continue;
    const sequence = sequenceOf(item, tripStops);
    const stopTime = tripStops.find((row) => row.stopSequence === sequence);
    if (!stopTime) {
      const delay = item.departureDelay ?? item.arrivalDelay;
      if (delay !== undefined) carried = delay;
      continue;
    }
    const clock = stopTime.departureTime || stopTime.arrivalTime;
    if (!clock) continue;
    const scheduled = gtfsTimeOnServiceDate(call.serviceDate, clock, dataset.timezone);
    const resolved = delayFromUpdate(item, {
      ...call,
      kind: "departure",
      scheduled,
      stopSequence: sequence,
    });
    if (resolved !== null) carried = resolved;
  }
  return carried;
}

function sequenceOf(update: StopTimeUpdate, tripStops: StopTime[]): number {
  if (update.stopSequence !== undefined) return update.stopSequence;
  if (!update.stopId) return -1;
  return tripStops.find((row) => row.stopId === update.stopId)?.stopSequence ?? -1;
}
