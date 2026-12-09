import type { StopDto } from "../../../shared/api.ts";
import type { GtfsDataset, Stop } from "./dataset.ts";

/**
 * The paper timetable calls the Enfield stop "Street Side Cafe". The NTA feed
 * only says "Enfield", so the alias lives here, next to a few other expansions
 * of abbreviated stop names.
 */
export function displayName(name: string): string {
  switch (name) {
    case "Enfield":
      return "Enfield (Street Side Cafe)";
    case "Enfield Stn":
      return "Enfield Station";
    case "S O'Casey Br":
      return "S. O'Casey Bridge";
    case "Mullingar Stn":
      return "Mullingar Station";
    default:
      return name;
  }
}

const FEATURED = new Set([
  "Enfield",
  "Maynooth University",
  "Kilcock",
  "S O'Casey Br",
  "Mullingar Stn",
  "Connolly Station",
  "Heuston Station",
]);

export const DIRECTIONS = [
  { id: "1", label: "Towards Dublin", hint: "Maynooth and the city centre" },
  { id: "0", label: "Towards Mullingar", hint: "Kilcock, Enfield and Mullingar" },
] as const;

export function toStopDto(stop: Stop): StopDto {
  return {
    stopId: stop.stopId,
    name: stop.name,
    displayName: displayName(stop.name),
    code: stop.code,
    lat: stop.lat,
    lon: stop.lon,
    featured: FEATURED.has(stop.name),
  };
}

/** Dublin-bound Enfield is the morning commute from the Street Side Cafe stop. */
export function defaultSelection(dataset: GtfsDataset): { stopId: string; directionId: string } {
  const directionId = "1";
  const stops = dataset.stopsByDirection.get(directionId) ?? [];
  const enfield = stops.find((stop) => stop.name === "Enfield");
  return { stopId: enfield?.stopId ?? stops[0]?.stopId ?? "", directionId };
}
