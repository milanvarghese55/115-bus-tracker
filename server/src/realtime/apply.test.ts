import { describe, expect, it } from "vitest";
import { buildDataset } from "../gtfs/dataset.ts";
import { scheduledCalls } from "../gtfs/departures.ts";
import { applyTripUpdates } from "./apply.ts";
import { parseFeed } from "./parseFeed.ts";
import type { TripUpdate } from "./types.ts";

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
    "t1,08:10:00,08:10:00,B,2",
    "t1,08:25:00,08:25:00,C,3",
    "t1,09:10:00,09:10:00,D,4",
  ].join("\n"),
  calendar:
    "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nweek,1,1,1,1,1,1,1,20260101,20261231\n",
});

const now = new Date("2026-12-09T07:50:00Z");

function callAt(stopId: string) {
  const call = scheduledCalls(dataset, { stopId, directionId: "1", now }).find(
    (item) => item.trip.tripId === "t1",
  );
  if (!call) throw new Error(`missing call at ${stopId}`);
  return call;
}

describe("applyTripUpdates", () => {
  it("leaves a trip with no realtime update on time", () => {
    const [timed] = applyTripUpdates([callAt("B")], [], dataset);
    expect(timed.status).toBe("on-time");
    expect(timed.delaySeconds).toBe(0);
    expect(timed.expected.toISOString()).toBe(timed.scheduled.toISOString());
  });

  it("adds a departure delay and marks two minutes or more as delayed", () => {
    const update: TripUpdate = {
      tripId: "t1",
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [
        { stopSequence: 2, departureDelay: 180, scheduleRelationship: "SCHEDULED" },
      ],
    };
    const [timed] = applyTripUpdates([callAt("B")], [update], dataset);
    expect(timed.delaySeconds).toBe(180);
    expect(timed.status).toBe("delayed");
    expect(timed.expected.toISOString()).toBe("2026-12-09T08:13:00.000Z");
  });

  it("keeps a one-minute delay on time but still shifts the expected clock", () => {
    const update: TripUpdate = {
      tripId: "t1",
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [{ stopId: "B", departureDelay: 60, scheduleRelationship: "SCHEDULED" }],
    };
    const [timed] = applyTripUpdates([callAt("B")], [update], dataset);
    expect(timed.status).toBe("on-time");
    expect(timed.expected.toISOString()).toBe("2026-12-09T08:11:00.000Z");
  });

  it("prefers an absolute predicted time over a delay field", () => {
    const scheduled = callAt("B").scheduled;
    const predicted = Math.floor(scheduled.getTime() / 1000) + 30;
    const update: TripUpdate = {
      tripId: "t1",
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [
        {
          stopSequence: 2,
          departureDelay: 600,
          departureTime: predicted,
          scheduleRelationship: "SCHEDULED",
        },
      ],
    };
    const [timed] = applyTripUpdates([callAt("B")], [update], dataset);
    expect(timed.delaySeconds).toBe(30);
    expect(timed.status).toBe("on-time");
  });

  it("marks an early bus", () => {
    const update: TripUpdate = {
      tripId: "t1",
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [
        { stopSequence: 2, departureDelay: -120, scheduleRelationship: "SCHEDULED" },
      ],
    };
    const [timed] = applyTripUpdates([callAt("B")], [update], dataset);
    expect(timed.status).toBe("early");
    expect(timed.delaySeconds).toBe(-120);
  });

  it("marks a cancelled trip and a skipped stop", () => {
    const cancelled: TripUpdate = {
      tripId: "t1",
      scheduleRelationship: "CANCELED",
      stopTimeUpdates: [],
    };
    expect(applyTripUpdates([callAt("B")], [cancelled], dataset)[0].status).toBe("cancelled");

    const skipped: TripUpdate = {
      tripId: "t1",
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [{ stopSequence: 2, scheduleRelationship: "SKIPPED" }],
    };
    expect(applyTripUpdates([callAt("B")], [skipped], dataset)[0].status).toBe("skipped");
  });

  it("propagates an earlier delay until a later stop publishes its own", () => {
    const update: TripUpdate = {
      tripId: "t1",
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [
        { stopSequence: 1, departureDelay: 300, scheduleRelationship: "SCHEDULED" },
        { stopSequence: 2, departureDelay: 60, scheduleRelationship: "SCHEDULED" },
      ],
    };
    const [atUniversity] = applyTripUpdates([callAt("C")], [update], dataset);
    const [atKilcock] = applyTripUpdates([callAt("B")], [update], dataset);
    expect(atUniversity.delaySeconds).toBe(60);
    expect(atKilcock.delaySeconds).toBe(60);
    const onlyEarly: TripUpdate = {
      tripId: "t1",
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [
        { stopSequence: 1, departureDelay: 300, scheduleRelationship: "SCHEDULED" },
      ],
    };
    expect(applyTripUpdates([callAt("C")], [onlyEarly], dataset)[0].delaySeconds).toBe(300);
  });

  it("turns an earlier absolute time into a delay for later stops", () => {
    const first = callAt("A");
    const predicted = Math.floor(first.scheduled.getTime() / 1000) + 240;
    const update: TripUpdate = {
      tripId: "t1",
      scheduleRelationship: "SCHEDULED",
      stopTimeUpdates: [
        { stopSequence: 1, departureTime: predicted, scheduleRelationship: "SCHEDULED" },
      ],
    };
    expect(applyTripUpdates([callAt("C")], [update], dataset)[0].delaySeconds).toBe(240);
  });
});

describe("parseFeed", () => {
  it("reads snake_case and camelCase, including numeric enums", () => {
    const snake = parseFeed({
      header: { gtfs_realtime_version: "2.0", timestamp: "1765267200" },
      entity: [
        {
          id: "1",
          trip_update: {
            trip: { trip_id: "t1", route_id: "r1", schedule_relationship: "CANCELED" },
            stop_time_update: [],
          },
        },
        {
          id: "2",
          vehicle: {
            trip: { trip_id: "t1", route_id: "r1" },
            position: { latitude: 53.41, longitude: -6.83, bearing: 90 },
            vehicle: { id: "BE12", label: "115" },
          },
        },
      ],
    });
    expect(snake.tripUpdates[0]).toMatchObject({ tripId: "t1", scheduleRelationship: "CANCELED" });
    expect(snake.vehicles[0]).toMatchObject({ latitude: 53.41, label: "115" });

    const camel = parseFeed({
      entity: [
        {
          id: "3",
          tripUpdate: {
            trip: { tripId: "t1", scheduleRelationship: 0 },
            stopTimeUpdate: [
              { stopSequence: 2, scheduleRelationship: 1, departure: { delay: 90 } },
            ],
          },
        },
      ],
    });
    expect(camel.tripUpdates[0].stopTimeUpdates[0]).toMatchObject({
      stopSequence: 2,
      scheduleRelationship: "SKIPPED",
      departureDelay: 90,
    });
  });
});
