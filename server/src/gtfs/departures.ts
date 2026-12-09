import { addCalendarDays, civilDateInZone, gtfsTimeOnServiceDate } from "../../../shared/time.ts";
import { isServiceActive } from "./calendar.ts";
import type { GtfsDataset, Route, Stop, Trip } from "./dataset.ts";

export type ScheduledCall = {
  trip: Trip;
  route: Route;
  stop: Stop;
  serviceDate: string;
  scheduled: Date;
  kind: "departure" | "arrival";
  stopSequence: number;
  isLastStop: boolean;
};

const LOOKBACK_MS = 45 * 60 * 1000;
const HORIZON_MS = 20 * 60 * 60 * 1000;

/**
 * Scheduled calls at one stop. The window reaches back 45 minutes so a bus
 * that is already late can still be matched to a realtime prediction, and
 * forward 20 hours so an evening query still shows the first buses tomorrow.
 */
export function scheduledCalls(
  dataset: GtfsDataset,
  query: {
    stopId: string;
    directionId: string;
    now: Date;
    lookbackMs?: number;
    horizonMs?: number;
  },
): ScheduledCall[] {
  const stop = dataset.stops.get(query.stopId);
  if (!stop) return [];
  const windowStart = query.now.getTime() - (query.lookbackMs ?? LOOKBACK_MS);
  const windowEnd = query.now.getTime() + (query.horizonMs ?? HORIZON_MS);
  const today = civilDateInZone(query.now, dataset.timezone);
  const serviceDates = [addCalendarDays(today, -1), today, addCalendarDays(today, 1)];
  const times = dataset.stopTimesByStop.get(query.stopId) ?? [];
  const results: ScheduledCall[] = [];

  for (const serviceDate of serviceDates) {
    for (const stopTime of times) {
      const trip = dataset.trips.get(stopTime.tripId);
      if (!trip || trip.directionId !== query.directionId) continue;
      if (!isServiceActive(dataset, trip.serviceId, serviceDate)) continue;
      const route = dataset.routes.get(trip.routeId);
      if (!route) continue;
      const last = dataset.lastSequence.get(trip.tripId) ?? stopTime.stopSequence;
      const isLastStop = stopTime.stopSequence === last;
      const clock = isLastStop
        ? stopTime.arrivalTime || stopTime.departureTime
        : stopTime.departureTime || stopTime.arrivalTime;
      if (!clock) continue;
      const scheduled = gtfsTimeOnServiceDate(serviceDate, clock, dataset.timezone);
      const millis = scheduled.getTime();
      if (millis < windowStart || millis > windowEnd) continue;
      results.push({
        trip,
        route,
        stop,
        serviceDate,
        scheduled,
        kind: isLastStop ? "arrival" : "departure",
        stopSequence: stopTime.stopSequence,
        isLastStop,
      });
    }
  }

  results.sort(
    (a, b) =>
      a.scheduled.getTime() - b.scheduled.getTime() || a.trip.tripId.localeCompare(b.trip.tripId),
  );
  return results;
}
