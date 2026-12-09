import { describe, expect, it } from "vitest";
import { buildDataset } from "./dataset.ts";
import { scheduledCalls } from "./departures.ts";

const files = {
  agency: "agency_id,agency_name,agency_timezone\n2,Bus Éireann,Europe/Dublin\n",
  routes:
    "route_id,agency_id,route_short_name,route_long_name,route_type\n2_115,2,115,Dublin - Mullingar,3\n",
  stops: [
    "stop_id,stop_code,stop_name,stop_lat,stop_lon",
    "ENF,103381,Enfield,53.414,-6.828",
    "MAY,103431,Maynooth University,53.382,-6.599",
    "DUB,2499,S O'Casey Br,53.348,-6.247",
  ].join("\n"),
  trips: [
    "route_id,service_id,trip_id,trip_headsign,direction_id,shape_id",
    "2_115,week,to-dublin,Dublin,1,",
    "2_115,week,to-mullingar,Mullingar,0,",
    "2_115,once,late,Dublin,1,",
  ].join("\n"),
  stopTimes: [
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence",
    "to-dublin,08:00:00,08:00:00,ENF,1",
    "to-dublin,08:20:00,08:21:00,MAY,2",
    "to-dublin,09:05:00,09:05:00,DUB,3",
    "to-mullingar,08:10:00,08:10:00,DUB,1",
    "to-mullingar,09:00:00,09:00:00,ENF,2",
    "late,25:10:00,25:10:00,ENF,1",
    "late,26:00:00,26:00:00,DUB,2",
  ].join("\n"),
  calendar: [
    "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date",
    "week,1,1,1,1,1,0,0,20261201,20261231",
    "once,0,0,0,0,0,0,0,20261209,20261209",
  ].join("\n"),
  calendarDates: "service_id,date,exception_type\nonce,20261209,1\n",
};

const dataset = buildDataset(files);

describe("scheduledCalls", () => {
  const morning = new Date("2026-12-09T07:30:00Z");

  it("lists the Dublin-bound departure and ignores the other direction", () => {
    const calls = scheduledCalls(dataset, { stopId: "ENF", directionId: "1", now: morning });
    expect(calls.map((call) => call.trip.tripId)).toEqual(["to-dublin", "late"]);
    expect(calls[0]).toMatchObject({ kind: "departure", stopSequence: 1 });
    expect(calls[0].scheduled.toISOString()).toBe("2026-12-09T08:00:00.000Z");
  });

  it("treats the last stop on a trip as an arrival", () => {
    const calls = scheduledCalls(dataset, { stopId: "DUB", directionId: "1", now: morning });
    expect(calls[0]).toMatchObject({ trip: { tripId: "to-dublin" }, kind: "arrival" });
    expect(calls[0].scheduled.toISOString()).toBe("2026-12-09T09:05:00.000Z");
  });

  it("keeps a past-midnight trip on the previous service date", () => {
    const afterMidnight = new Date("2026-12-10T01:00:00Z");
    const calls = scheduledCalls(dataset, {
      stopId: "ENF",
      directionId: "1",
      now: afterMidnight,
      horizonMs: 2 * 60 * 60 * 1000,
    });
    expect(calls.map((call) => [call.trip.tripId, call.serviceDate])).toEqual([
      ["late", "20261209"],
    ]);
    expect(calls[0].scheduled.toISOString()).toBe("2026-12-10T01:10:00.000Z");
  });

  it("returns nothing for an unknown stop", () => {
    expect(scheduledCalls(dataset, { stopId: "nope", directionId: "1", now: morning })).toEqual([]);
  });
});
