import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { demoGtfsDir, demoSnapshotPath } from "../paths.ts";
import { patternsFromFeed } from "../realtime/demo.ts";
import { parseFeed } from "../realtime/parseFeed.ts";
import { scheduledCalls } from "./departures.ts";
import { loadGtfsDirectory } from "./dataset.ts";
import { defaultSelection } from "./labels.ts";

describe("bundled route 115 extract", () => {
  const dataset = loadGtfsDirectory(demoGtfsDir);

  it("keeps the 115 family and names the default stop", () => {
    expect(new Set([...dataset.routes.values()].map((route) => route.shortName))).toEqual(
      new Set(["115", "115C", "115X"]),
    );
    const selection = defaultSelection(dataset);
    expect(selection.directionId).toBe("1");
    expect(dataset.stops.get(selection.stopId)?.name).toBe("Enfield");
    expect(
      dataset.stopsByDirection.get("1")?.some((stop) => stop.name === "Maynooth University"),
    ).toBe(true);
  });

  it("has Dublin-bound departures from Enfield on the morning of 9 December 2026", () => {
    const selection = defaultSelection(dataset);
    const calls = scheduledCalls(dataset, {
      stopId: selection.stopId,
      directionId: "1",
      now: new Date("2026-12-09T08:00:00Z"),
    });
    expect(calls.length).toBeGreaterThan(0);
    expect(["115", "115C", "115X"]).toContain(calls[0].route.shortName);
    expect(calls[0].scheduled.toISOString() < "2026-12-09T12:00:00.000Z").toBe(true);
  });

  it("includes a sample realtime snapshot with delay, cancellation and a skip", () => {
    const feed = parseFeed(JSON.parse(fs.readFileSync(demoSnapshotPath, "utf8")));
    const patterns = patternsFromFeed(feed);
    expect(patterns.some((pattern) => pattern.cancelled)).toBe(true);
    expect(patterns.some((pattern) => pattern.skipped)).toBe(true);
    expect(patterns.some((pattern) => pattern.delaySeconds >= 600)).toBe(true);
    expect(patterns.some((pattern) => pattern.showVehicle)).toBe(true);
  });
});
