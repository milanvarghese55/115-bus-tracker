import { describe, expect, it } from "vitest";
import { buildDataset } from "./gtfs/dataset.ts";
import { scheduledTripCalls } from "./gtfs/departures.ts";
import { applyTripUpdates } from "./realtime/apply.ts";
import type { TripUpdate } from "./realtime/types.ts";
import { destinationEta } from "../../shared/journey.ts";
import type { TripStopDto } from "../../shared/api.ts";

const dataset = buildDataset({
  agency: "agency_id,agency_name,agency_timezone\n2,Bus Éireann,Europe/Dublin\n",
  routes: "route_id,route_short_name,route_long_name\nr1,115,Dublin - Mullingar\n",
  stops: [
    "stop_id,stop_name,stop_lat,stop_lon",
    "A,Enfield,53.41,-6.83",
    "B,Kilcock,53.40,-6.67",
    "C,Maynooth University,53.38,-6.60",
    "D,S O'Casey Br,53.35,-6.25",
  ].join("\n"),
  trips: "route_id,service_id,trip_id,trip_headsign,direction_id\nr1,week,t1,Dublin,1\n",
  stopTimes: [
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence",
    "t1,08:00:00,08:00:00,A,1",
    "t1,08:18:00,08:19:00,B,2",
    "t1,08:32:00,08:33:00,C,3",
    "t1,09:10:00,09:10:00,D,4",
  ].join("\n"),
  calendar:
    "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nweek,1,1,1,1,1,1,1,20260101,20261231\n",
});

describe("trip timeline", () => {
  it("lists every stop in order and uses arrival times after boarding", () => {
    const calls = scheduledTripCalls(dataset, "t1", "20261209", 1);
    expect(calls.map((call) => [call.stop.stopId, call.kind])).toEqual([
      ["A", "departure"],
      ["B", "arrival"],
      ["C", "arrival"],
      ["D", "arrival"],
    ]);
    expect(calls[2].scheduled.toISOString()).toBe("2026-12-09T08:32:00.000Z");
  });

  it("propagates a boarding delay to later stops on the timeline", () => {
    const calls = scheduledTripCalls(dataset, "t1", "20261209", 1);
    const update: TripUpdate = {
      tripId: "t1",
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [
        { stopSequence: 1, departureDelay: 180, scheduleRelationship: "SCHEDULED" },
      ],
    };
    const timed = applyTripUpdates(calls, [update], dataset);
    expect(timed.map((call) => call.delaySeconds)).toEqual([180, 180, 180, 180]);
    expect(timed[2].expected.toISOString()).toBe("2026-12-09T08:35:00.000Z");

    const stops: TripStopDto[] = timed.map((call) => ({
      stopId: call.stop.stopId,
      name: call.stop.name,
      displayName: call.stop.name,
      stopSequence: call.stopSequence,
      scheduled: call.scheduled.toISOString(),
      expected: call.expected.toISOString(),
      delaySeconds: call.delaySeconds,
      status: call.status,
      kind: call.kind,
      phase: call.stopSequence === 1 ? "boarding" : call.stopSequence < 1 ? "passed" : "upcoming",
    }));
    const eta = destinationEta(stops, "A", "C");
    expect(eta?.durationMinutes).toBe(32);
    expect(eta?.arrival).toBe("2026-12-09T08:35:00.000Z");
  });

  it("marks a skipped destination on the same trip", () => {
    const calls = scheduledTripCalls(dataset, "t1", "20261209", 1);
    const update: TripUpdate = {
      tripId: "t1",
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [{ stopSequence: 3, scheduleRelationship: "SKIPPED" }],
    };
    const timed = applyTripUpdates(calls, [update], dataset);
    expect(timed.find((call) => call.stop.stopId === "C")?.status).toBe("skipped");
    expect(timed.find((call) => call.stop.stopId === "D")?.status).toBe("on-time");
  });
});
