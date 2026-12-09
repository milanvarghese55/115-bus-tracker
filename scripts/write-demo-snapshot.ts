import fs from "node:fs";
import { loadGtfsDirectory } from "../server/src/gtfs/dataset.ts";
import { defaultSelection } from "../server/src/gtfs/labels.ts";
import { scheduledCalls } from "../server/src/gtfs/departures.ts";
import { demoGtfsDir, demoSnapshotPath } from "../server/src/paths.ts";

/**
 * Build a GTFS-Realtime sample from the bundled timetable.
 * The running app rebinds these delays onto the next departures, so the
 * trip ids below are a real example from the morning of 9 December 2026
 * rather than the ids you will see on the board later in the day.
 */
const dataset = loadGtfsDirectory(demoGtfsDir);
const selection = defaultSelection(dataset);
const now = new Date("2026-12-09T08:00:00Z");
const calls = scheduledCalls(dataset, {
  stopId: selection.stopId,
  directionId: selection.directionId,
  now,
}).slice(0, 6);

if (calls.length < 6) {
  throw new Error(
    `Expected at least 6 morning departures at ${selection.stopId}, found ${calls.length}`,
  );
}

const patterns = [
  { delaySeconds: 180, vehicle: true },
  { delaySeconds: 0, vehicle: false },
  { delaySeconds: 780, vehicle: true },
  { cancelled: true },
  { delaySeconds: -120, vehicle: false },
  { skipped: true },
] as const;

const entity = calls.map((call, index) => {
  const pattern = patterns[index];
  if ("cancelled" in pattern) {
    return {
      id: `sample-${index + 1}`,
      tripUpdate: {
        trip: {
          tripId: call.trip.tripId,
          routeId: call.trip.routeId,
          scheduleRelationship: "CANCELED",
        },
        stopTimeUpdate: [],
      },
    };
  }
  if ("skipped" in pattern) {
    return {
      id: `sample-${index + 1}`,
      tripUpdate: {
        trip: {
          tripId: call.trip.tripId,
          routeId: call.trip.routeId,
          scheduleRelationship: "SCHEDULED",
        },
        stopTimeUpdate: [
          {
            stopSequence: call.stopSequence,
            stopId: call.stop.stopId,
            scheduleRelationship: "SKIPPED",
          },
        ],
      },
    };
  }
  return {
    id: `sample-${index + 1}`,
    tripUpdate: {
      trip: {
        tripId: call.trip.tripId,
        routeId: call.trip.routeId,
        scheduleRelationship: "SCHEDULED",
      },
      stopTimeUpdate: [
        {
          stopSequence: call.stopSequence,
          stopId: call.stop.stopId,
          scheduleRelationship: "SCHEDULED",
          departure: { delay: pattern.delaySeconds },
        },
      ],
    },
  };
});

const vehicles = calls.flatMap((call, index) => {
  const pattern = patterns[index];
  if (!("vehicle" in pattern) || !pattern.vehicle) return [];
  return [
    {
      id: `sample-vehicle-${index + 1}`,
      vehicle: {
        trip: { tripId: call.trip.tripId, routeId: call.trip.routeId },
        position: {
          latitude: Number((call.stop.lat - 0.01).toFixed(5)),
          longitude: Number((call.stop.lon - 0.02).toFixed(5)),
          bearing: 80,
        },
        vehicle: { id: `BE-${index + 1}`, label: call.route.shortName },
        timestamp: Math.floor(now.getTime() / 1000),
      },
    },
  ];
});

const feed = {
  header: {
    gtfsRealtimeVersion: "2.0",
    timestamp: Math.floor(now.getTime() / 1000),
  },
  entity: [...entity, ...vehicles],
};

fs.writeFileSync(demoSnapshotPath, `${JSON.stringify(feed, null, 2)}\n`);
console.log(`Wrote ${demoSnapshotPath} from stop ${selection.stopId}`);
