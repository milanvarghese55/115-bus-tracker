export type AppConfig = {
  port: number;
  apiKey: string;
  gtfsUrl: string;
  tripUpdatesUrl: string;
  vehiclesUrl: string;
  pollMs: number;
  gtfsMaxAgeMs: number;
};

const GTFS_URL = "https://www.transportforireland.ie/transitData/Data/GTFS_Realtime.zip";
const TRIP_UPDATES_URL = "https://api.nationaltransport.ie/gtfsr/v2/TripUpdates?format=json";
const VEHICLES_URL = "https://api.nationaltransport.ie/gtfsr/v2/Vehicles?format=json";

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    port: positive(env.PORT, 3001),
    apiKey: (env.NTA_API_KEY ?? "").trim(),
    gtfsUrl: env.GTFS_URL?.trim() || GTFS_URL,
    tripUpdatesUrl: env.TRIP_UPDATES_URL?.trim() || TRIP_UPDATES_URL,
    vehiclesUrl: env.VEHICLES_URL?.trim() || VEHICLES_URL,
    pollMs: positive(env.POLL_MS, 30_000),
    gtfsMaxAgeMs: positive(env.GTFS_MAX_AGE_MS, 12 * 60 * 60 * 1000),
  };
}

function positive(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
