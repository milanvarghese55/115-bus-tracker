import { describe, expect, it } from "vitest";
import { interpolateAlongRoute, snapToShape } from "./shape.ts";

/** A dog-leg: east along a road, then north. The straight line between the ends cuts the corner. */
const ROAD: [number, number][] = [
  [53.41, -6.83],
  [53.41, -6.75],
  [53.45, -6.75],
];

describe("road-shape interpolation", () => {
  it("snaps a nearby stop onto the polyline", () => {
    const snapped = snapToShape({ lat: 53.4104, lon: -6.8 }, ROAD);
    expect(snapped.lat).toBeCloseTo(53.41, 3);
    expect(snapped.lon).toBeCloseTo(-6.8, 3);
    expect(snapped.along).toBeGreaterThan(0);
  });

  it("walks the road instead of cutting the corner", () => {
    const stops = [
      { when: 0, lat: 53.41, lon: -6.83 },
      { when: 10_000, lat: 53.45, lon: -6.75 },
    ];
    const alongRoad = interpolateAlongRoute(stops, 5_000, ROAD);
    const straight = interpolateAlongRoute(stops, 5_000);
    // Halfway in time is near the corner of the dog-leg, not the diagonal midpoint.
    expect(alongRoad.lat).toBeCloseTo(53.41, 2);
    expect(alongRoad.lon).toBeGreaterThan(-6.78);
    expect(straight.lat).toBeGreaterThan(53.42);
    expect(alongRoad.lat).toBeLessThan(straight.lat);
  });

  it("stays at the first stop before departure and at the last stop after arrival", () => {
    const stops = [
      { when: 1_000, lat: 53.41, lon: -6.83 },
      { when: 5_000, lat: 53.45, lon: -6.75 },
    ];
    expect(interpolateAlongRoute(stops, 0, ROAD)).toMatchObject({ lat: 53.41, lon: -6.83 });
    expect(interpolateAlongRoute(stops, 9_000, ROAD)).toMatchObject({ lat: 53.45, lon: -6.75 });
  });
});
