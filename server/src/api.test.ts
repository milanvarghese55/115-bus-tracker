import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { createApp } from "./app.ts";
import type { AppConfig } from "./config.ts";
import { openStore } from "./store.ts";

const config: AppConfig = {
  port: 0,
  apiKey: "",
  gtfsUrl: "https://example.invalid/gtfs.zip",
  tripUpdatesUrl: "https://example.invalid/trips",
  vehiclesUrl: "https://example.invalid/vehicles",
  pollMs: 30_000,
  gtfsMaxAgeMs: 1000,
};

describe("HTTP API", () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    const app = createApp(openStore(config));
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const address = server.address() as AddressInfo;
    base = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  it("serves demo metadata and a departure board", async () => {
    const health = await fetch(`${base}/api/health`).then((response) => response.json());
    expect(health).toEqual({ ok: true, mode: "demo" });

    const meta = await fetch(`${base}/api/meta`).then((response) => response.json());
    expect(meta.mode).toBe("demo");
    expect(meta.realtime).toBe("sample");
    expect(meta.defaultDirectionId).toBe("1");

    const board = await fetch(
      `${base}/api/departures?stopId=${meta.defaultStopId}&directionId=1`,
    ).then((response) => response.json());
    expect(board.realtime).toBe("sample");
    expect(board.stop.displayName).toBe("Enfield (Street Side Cafe)");
    expect(board.departures.length).toBeGreaterThan(0);
    expect(
      board.departures.some((departure: { status: string }) => departure.status === "cancelled"),
    ).toBe(true);
    expect(board.departures[0].serviceDate).toMatch(/^\d{8}$/);

    const trip = await fetch(
      `${base}/api/trip?tripId=${board.departures[0].tripId}&stopId=${meta.defaultStopId}&serviceDate=${board.departures[0].serviceDate}`,
    ).then((response) => response.json());
    expect(trip.boardingStopId).toBe(meta.defaultStopId);
    expect(trip.stops.length).toBeGreaterThan(2);
    expect(trip.stops.some((stop: { phase: string }) => stop.phase === "boarding")).toBe(true);
    expect(trip.defaultDestinationStopId).toBeTruthy();
  });

  it("returns 404 for an unknown trip", async () => {
    const response = await fetch(
      `${base}/api/trip?tripId=nope&stopId=8310B103381&serviceDate=20261209`,
    );
    expect(response.status).toBe(404);
  });

  it("returns 404 for an unknown stop", async () => {
    const response = await fetch(`${base}/api/departures?stopId=nope&directionId=1`);
    expect(response.status).toBe(404);
  });
});
