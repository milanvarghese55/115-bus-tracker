import { describe, expect, it } from "vitest";
import { buildDataset } from "../gtfs/dataset.ts";
import { scheduledCalls } from "../gtfs/departures.ts";
import { applyTripUpdates } from "./apply.ts";
import { patternsFromFeed, synthesizeDemoFeed } from "./demo.ts";
import type { FeedMessage } from "./types.ts";

const dataset = buildDataset({
  agency: "agency_id,agency_name,agency_timezone\n2,Bus Éireann,Europe/Dublin\n",
  routes: "route_id,route_short_name,route_long_name\nr1,115,Dublin - Mullingar\n",
  stops: "stop_id,stop_name,stop_lat,stop_lon\nA,Enfield,53.41,-6.83\nB,Kilcock,53.40,-6.67\n",
  trips: [
    "route_id,service_id,trip_id,trip_headsign,direction_id,shape_id",
    "r1,week,early,Dublin,1,road",
    "r1,week,later,Dublin,1,road",
  ].join("\n"),
  stopTimes: [
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence",
    "early,08:00:00,08:00:00,A,1",
    "early,08:20:00,08:20:00,B,2",
    "later,08:40:00,08:40:00,A,1",
    "later,09:00:00,09:00:00,B,2",
  ].join("\n"),
  calendar:
    "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nweek,1,1,1,1,1,1,1,20260101,20261231\n",
  shapes: [
    "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence",
    "road,53.41,-6.83,1",
    "road,53.41,-6.75,2",
    "road,53.40,-6.67,3",
  ].join("\n"),
});

const template: FeedMessage = {
  tripUpdates: [
    {
      tripId: "sample-a",
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [{ departureDelay: 180, scheduleRelationship: "SCHEDULED" }],
    },
    {
      tripId: "sample-b",
      scheduleRelationship: "CANCELED",
      stopTimeUpdates: [],
    },
  ],
  vehicles: [{ id: "v", tripId: "sample-a", latitude: 53.4, longitude: -6.8 }],
};

describe("demo realtime", () => {
  it("reads delays, cancellations and vehicle flags from a snapshot", () => {
    expect(patternsFromFeed(template)).toEqual([
      { cancelled: false, skipped: false, delaySeconds: 180, showVehicle: true },
      { cancelled: true, skipped: false, delaySeconds: 0, showVehicle: false },
    ]);
  });

  it("applies those patterns to the next scheduled calls, in order", () => {
    const now = new Date("2026-12-09T08:10:00Z");
    const calls = scheduledCalls(dataset, { stopId: "A", directionId: "1", now });
    const feed = synthesizeDemoFeed(calls, template, dataset, now);
    const timed = applyTripUpdates(calls, feed.tripUpdates, dataset);
    expect(timed.map((call) => [call.trip.tripId, call.status, call.delaySeconds])).toEqual([
      ["early", "delayed", 180],
      ["later", "cancelled", 0],
    ]);
    expect(feed.vehicles).toHaveLength(1);
    expect(feed.vehicles[0].tripId).toBe("early");
    // Three minutes late, so the bus is still between Enfield and Kilcock,
    // behind where an on-time bus would be.
    expect(feed.vehicles[0].longitude).toBeGreaterThan(-6.83);
    expect(feed.vehicles[0].longitude).toBeLessThan(-6.75);
  });
});
