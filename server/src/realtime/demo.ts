import { gtfsTimeOnServiceDate } from "../../../shared/time.ts";
import type { GtfsDataset } from "../gtfs/dataset.ts";
import type { ScheduledCall } from "../gtfs/departures.ts";
import type { FeedMessage, TripUpdate, VehiclePosition } from "./types.ts";

export type DemoPattern = {
  cancelled: boolean;
  skipped: boolean;
  delaySeconds: number;
  showVehicle: boolean;
};

/**
 * The checked-in snapshot is a realistic GTFS-Realtime document tied to a
 * particular morning. Demo mode copies its delays, cancellation and skip
 * flags onto whatever the next departures are, so the board is never empty
 * just because that morning has passed.
 */
export function patternsFromFeed(feed: FeedMessage): DemoPattern[] {
  const withVehicle = new Set(
    feed.vehicles
      .map((vehicle) => vehicle.tripId)
      .filter((tripId): tripId is string => Boolean(tripId)),
  );
  return feed.tripUpdates.map((update) => {
    if (update.scheduleRelationship === "CANCELED") {
      return { cancelled: true, skipped: false, delaySeconds: 0, showVehicle: false };
    }
    if (update.stopTimeUpdates.some((stop) => stop.scheduleRelationship === "SKIPPED")) {
      return { cancelled: false, skipped: true, delaySeconds: 0, showVehicle: false };
    }
    const delay =
      update.stopTimeUpdates.find((stop) => stop.departureDelay !== undefined)?.departureDelay ??
      update.stopTimeUpdates.find((stop) => stop.arrivalDelay !== undefined)?.arrivalDelay ??
      0;
    return {
      cancelled: false,
      skipped: false,
      delaySeconds: delay,
      showVehicle: withVehicle.has(update.tripId),
    };
  });
}

export function synthesizeDemoFeed(
  calls: ScheduledCall[],
  template: FeedMessage,
  dataset: GtfsDataset,
  now: Date,
): FeedMessage {
  const patterns = patternsFromFeed(template);
  const tripUpdates: TripUpdate[] = [];
  const vehicles: VehiclePosition[] = [];
  const count = Math.min(calls.length, patterns.length);

  for (let index = 0; index < count; index += 1) {
    const call = calls[index];
    const pattern = patterns[index];
    if (pattern.cancelled) {
      tripUpdates.push({
        tripId: call.trip.tripId,
        routeId: call.trip.routeId,
        scheduleRelationship: "CANCELED",
        stopTimeUpdates: [],
      });
      continue;
    }
    if (pattern.skipped) {
      tripUpdates.push({
        tripId: call.trip.tripId,
        routeId: call.trip.routeId,
        scheduleRelationship: "SCHEDULED",
        stopTimeUpdates: [
          {
            stopId: call.stop.stopId,
            stopSequence: call.stopSequence,
            scheduleRelationship: "SKIPPED",
          },
        ],
      });
      continue;
    }
    tripUpdates.push({
      tripId: call.trip.tripId,
      routeId: call.trip.routeId,
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [
        {
          stopId: call.stop.stopId,
          stopSequence: call.stopSequence,
          scheduleRelationship: "SCHEDULED",
          arrivalDelay: pattern.delaySeconds,
          departureDelay: pattern.delaySeconds,
        },
      ],
    });
    if (pattern.showVehicle) {
      const position = busPosition(dataset, call, now.getTime() - pattern.delaySeconds * 1000);
      vehicles.push({
        id: `demo-${call.trip.tripId}`,
        tripId: call.trip.tripId,
        routeId: call.trip.routeId,
        latitude: position.lat,
        longitude: position.lon,
        bearing: position.bearing,
        label: call.route.shortName,
      });
    }
  }

  return {
    timestamp: Math.floor(now.getTime() / 1000),
    tripUpdates,
    vehicles,
  };
}

function busPosition(
  dataset: GtfsDataset,
  call: ScheduledCall,
  effectiveNowMs: number,
): { lat: number; lon: number; bearing?: number } {
  const points: { when: number; lat: number; lon: number }[] = [];
  for (const stopTime of dataset.stopTimesByTrip.get(call.trip.tripId) ?? []) {
    const stop = dataset.stops.get(stopTime.stopId);
    const clock = stopTime.departureTime || stopTime.arrivalTime;
    if (!stop || !clock) continue;
    points.push({
      when: gtfsTimeOnServiceDate(call.serviceDate, clock, dataset.timezone).getTime(),
      lat: stop.lat,
      lon: stop.lon,
    });
  }
  if (points.length === 0) return { lat: call.stop.lat, lon: call.stop.lon };
  if (effectiveNowMs <= points[0].when) {
    return {
      ...endpoint(points[0]),
      bearing: points[1] ? bearing(points[0], points[1]) : undefined,
    };
  }
  for (let index = 1; index < points.length; index += 1) {
    if (effectiveNowMs <= points[index].when) {
      const previous = points[index - 1];
      const next = points[index];
      const span = next.when - previous.when;
      const fraction = span <= 0 ? 1 : (effectiveNowMs - previous.when) / span;
      const clamped = Math.min(1, Math.max(0, fraction));
      return {
        lat: previous.lat + (next.lat - previous.lat) * clamped,
        lon: previous.lon + (next.lon - previous.lon) * clamped,
        bearing: bearing(previous, next),
      };
    }
  }
  return endpoint(points[points.length - 1]);
}

function endpoint(point: { lat: number; lon: number }): { lat: number; lon: number } {
  return { lat: point.lat, lon: point.lon };
}

function bearing(from: { lat: number; lon: number }, to: { lat: number; lon: number }): number {
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLon = ((to.lon - from.lon) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180) / Math.PI;
}
