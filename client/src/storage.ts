import type { MetaResponse } from "../../shared/api.ts";

export type FavouriteStop = {
  stopId: string;
  directionId: string;
};

const SELECTION_KEY = "route-115-selection";
const FAVOURITES_KEY = "route-115-favourites";
const ROUTES_KEY = "route-115-variants";

export function readSavedSelection(): { stopId?: string; directionId?: string } {
  try {
    const raw = sessionStorage.getItem(SELECTION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { stopId?: string; directionId?: string };
    return parsed ?? {};
  } catch {
    return {};
  }
}

export function writeSavedSelection(stopId: string, directionId: string): void {
  try {
    sessionStorage.setItem(SELECTION_KEY, JSON.stringify({ stopId, directionId }));
  } catch {
    // Private browsing can block storage. The board still works.
  }
}

export function readFavourites(): FavouriteStop[] | null {
  try {
    const raw = localStorage.getItem(FAVOURITES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FavouriteStop[];
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (item) =>
        item &&
        typeof item.stopId === "string" &&
        (item.directionId === "0" || item.directionId === "1"),
    );
  } catch {
    return null;
  }
}

export function writeFavourites(favourites: FavouriteStop[]): void {
  try {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify(favourites));
  } catch {
    // Ignore quota or private-mode failures.
  }
}

export function defaultFavourites(meta: MetaResponse): FavouriteStop[] {
  const inbound = meta.stops["1"] ?? [];
  const outbound = meta.stops["0"] ?? [];
  const find = (list: typeof inbound, name: string) => list.find((stop) => stop.name === name);
  const seeds: FavouriteStop[] = [];
  const enfield = find(inbound, "Enfield");
  const maynooth = find(inbound, "Maynooth University");
  const dublin = find(outbound, "S O'Casey Br") ?? find(inbound, "S O'Casey Br");
  if (enfield) seeds.push({ stopId: enfield.stopId, directionId: "1" });
  if (maynooth) seeds.push({ stopId: maynooth.stopId, directionId: "1" });
  if (dublin) seeds.push({ stopId: dublin.stopId, directionId: "0" });
  return seeds;
}

export function sameFavourite(a: FavouriteStop, b: FavouriteStop): boolean {
  return a.stopId === b.stopId && a.directionId === b.directionId;
}

export function readEnabledRoutes(): string[] | null {
  try {
    const raw = localStorage.getItem(ROUTES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as string[];
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((item) => item === "115" || item === "115C" || item === "115X");
  } catch {
    return null;
  }
}

export function writeEnabledRoutes(routes: string[]): void {
  try {
    localStorage.setItem(ROUTES_KEY, JSON.stringify(routes));
  } catch {
    // Ignore quota or private-mode failures.
  }
}
