import fs from "node:fs";
import path from "node:path";
import type { AppConfig } from "./config.ts";
import { loadGtfsDirectory } from "./gtfs/dataset.ts";
import { downloadToFile, trimGtfsZip } from "./gtfs/trim.ts";
import { cacheDir, demoGtfsDir, demoSnapshotPath } from "./paths.ts";
import { parseFeed } from "./realtime/parseFeed.ts";
import type { BoardSource } from "./board.ts";

export type Store = BoardSource;

export function openStore(config: AppConfig): Store {
  const snapshot = parseFeed(JSON.parse(fs.readFileSync(demoSnapshotPath, "utf8")));
  return {
    mode: config.apiKey ? "live" : "demo",
    timetable: "bundled",
    dataset: loadGtfsDirectory(demoGtfsDir),
    snapshot,
    tripUpdates: [],
    vehicles: [],
    realtimeAt: null,
    realtimeError: null,
    refreshError: null,
    refreshedAt: null,
  };
}

/**
 * Live mode keeps one in-memory copy of the feeds and serves every browser
 * from it. The API key stays in this process. A GTFS refresh runs in the
 * background because trip ids change when the NTA republishes the timetable.
 */
export function startBackground(store: Store, config: AppConfig): () => void {
  if (store.mode !== "live") return () => undefined;

  const poll = async () => {
    try {
      const [tripPayload, vehiclePayload] = await Promise.all([
        fetchNta(config.tripUpdatesUrl, config.apiKey),
        fetchNta(config.vehiclesUrl, config.apiKey),
      ]);
      const trips = parseFeed(tripPayload);
      const vehicles = parseFeed(vehiclePayload);
      const routeIds = new Set(store.dataset.routes.keys());
      const tripIds = new Set(store.dataset.trips.keys());
      store.tripUpdates = trips.tripUpdates.filter(
        (update) =>
          (update.routeId !== undefined && routeIds.has(update.routeId)) ||
          tripIds.has(update.tripId),
      );
      store.vehicles = vehicles.vehicles.filter(
        (vehicle) =>
          (vehicle.routeId !== undefined && routeIds.has(vehicle.routeId)) ||
          (vehicle.tripId !== undefined && tripIds.has(vehicle.tripId)),
      );
      store.realtimeAt = new Date();
      store.realtimeError = null;
    } catch (error) {
      store.realtimeError = error instanceof Error ? error.message : "Realtime request failed";
      console.error(`[nta] ${store.realtimeError}`);
    }
  };

  void poll();
  const timer = setInterval(() => void poll(), config.pollMs);
  void refreshTimetable(store, config)
    .then(() => poll())
    .catch((error: unknown) => {
      store.refreshError = error instanceof Error ? error.message : "GTFS refresh failed";
      console.error(`[gtfs] ${store.refreshError}`);
    });
  return () => clearInterval(timer);
}

async function refreshTimetable(store: Store, config: AppConfig): Promise<void> {
  const zipPath = path.join(cacheDir, "GTFS_Realtime.zip");
  const trimmed = path.join(cacheDir, "gtfs-115");
  fs.mkdirSync(cacheDir, { recursive: true });
  const freshEnough =
    fs.existsSync(zipPath) && Date.now() - fs.statSync(zipPath).mtimeMs < config.gtfsMaxAgeMs;
  if (!freshEnough) {
    console.log("[gtfs] Downloading the NTA static timetable");
    await downloadToFile(config.gtfsUrl, zipPath);
  }
  console.log("[gtfs] Trimming route 115 from the timetable");
  await trimGtfsZip(zipPath, trimmed, (message) => console.log(`[gtfs] ${message}`));
  store.dataset = loadGtfsDirectory(trimmed);
  store.timetable = "refreshed";
  store.refreshedAt = new Date();
  store.refreshError = null;
  console.log("[gtfs] Timetable refresh finished");
}

async function fetchNta(url: string, apiKey: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: {
      "x-api-key": apiKey,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) {
    throw new Error(`NTA responded ${response.status} for ${new URL(url).pathname}`);
  }
  return response.json();
}
