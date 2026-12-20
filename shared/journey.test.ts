import { describe, expect, it } from "vitest";
import type { TripStopDto } from "./api.ts";
import {
  countByRoute,
  defaultDestinationStopId,
  destinationEta,
  filterByRoutes,
  formatDuration,
} from "./journey.ts";

const stops: TripStopDto[] = [
  stop("ENF", "Enfield", 1, "boarding", "2026-12-09T08:00:00.000Z"),
  stop("KIL", "Kilcock", 2, "upcoming", "2026-12-09T08:18:00.000Z"),
  stop("MAY", "Maynooth University", 3, "upcoming", "2026-12-09T08:32:00.000Z", 180),
  stop("DUB", "S O'Casey Br", 4, "upcoming", "2026-12-09T09:10:00.000Z", 180),
];

describe("route variant filtering", () => {
  const buses = [
    { routeShortName: "115", tripId: "a" },
    { routeShortName: "115C", tripId: "b" },
    { routeShortName: "115X", tripId: "c" },
    { routeShortName: "115", tripId: "d" },
  ];

  it("keeps only the variants that are switched on", () => {
    expect(filterByRoutes(buses, ["115", "115X"]).map((bus) => bus.tripId)).toEqual([
      "a",
      "c",
      "d",
    ]);
  });

  it("counts each variant on the unfiltered board", () => {
    expect(countByRoute(buses)).toEqual({ "115": 2, "115C": 1, "115X": 1 });
  });
});

describe("destination ETA", () => {
  it("defaults inbound trips to Maynooth University, then Dublin", () => {
    expect(defaultDestinationStopId(stops, 1, "1")).toBe("MAY");
    expect(defaultDestinationStopId(stops, 3, "1")).toBe("DUB");
  });

  it("defaults outbound trips to Enfield when that stop is still ahead", () => {
    const outbound = [
      stop("DUB", "S O'Casey Br", 1, "boarding", "2026-12-09T17:00:00.000Z"),
      stop("MAY", "Maynooth University", 2, "upcoming", "2026-12-09T17:40:00.000Z"),
      stop("ENF", "Enfield", 3, "upcoming", "2026-12-09T18:05:00.000Z"),
    ];
    expect(defaultDestinationStopId(outbound, 1, "0")).toBe("ENF");
  });

  it("computes arrival time and journey duration from the boarding departure", () => {
    const eta = destinationEta(stops, "ENF", "MAY");
    expect(eta?.arrival).toBe("2026-12-09T08:32:00.000Z");
    expect(eta?.durationMinutes).toBe(32);
    expect(formatDuration(eta?.durationSeconds ?? 0)).toBe("32 min");
  });

  it("returns no ETA when the destination is skipped", () => {
    const skipped = stops.map((item) =>
      item.stopId === "MAY" ? { ...item, status: "skipped" as const } : item,
    );
    expect(destinationEta(skipped, "ENF", "MAY")).toBeNull();
  });
});

function stop(
  stopId: string,
  name: string,
  stopSequence: number,
  phase: TripStopDto["phase"],
  expected: string,
  delaySeconds = 0,
): TripStopDto {
  return {
    stopId,
    name,
    displayName: name,
    stopSequence,
    scheduled: expected,
    expected,
    delaySeconds,
    status: delaySeconds >= 120 ? "delayed" : "on-time",
    kind: phase === "boarding" ? "departure" : "arrival",
    phase,
  };
}
