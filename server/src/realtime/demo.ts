import { interpolateAlongRoute, type TimedStop } from "../../../shared/shape.ts";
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
  const points: TimedStop[] = [];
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
  const shape = call.trip.shapeId ? dataset.shapes.get(call.trip.shapeId) : undefined;
  return interpolateAlongRoute(points, effectiveNowMs, shape);
}
