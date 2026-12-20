import type { DeparturesResponse, MetaResponse, TripResponse } from "../../shared/api.ts";

export async function getMeta(signal?: AbortSignal): Promise<MetaResponse> {
  const response = await fetch("/api/meta", { signal });
  if (!response.ok) throw new Error("Could not load stops");
  return response.json() as Promise<MetaResponse>;
}

export async function getDepartures(
  stopId: string,
  directionId: string,
  signal?: AbortSignal,
): Promise<DeparturesResponse> {
  const params = new URLSearchParams({ stopId, directionId });
  const response = await fetch(`/api/departures?${params}`, { signal });
  if (!response.ok) throw new Error("Could not load departures");
  return response.json() as Promise<DeparturesResponse>;
}

export async function getTrip(
  tripId: string,
  stopId: string,
  serviceDate: string,
  signal?: AbortSignal,
): Promise<TripResponse> {
  const params = new URLSearchParams({ tripId, stopId, serviceDate });
  const response = await fetch(`/api/trip?${params}`, { signal });
  if (!response.ok) throw new Error("Could not load trip");
  return response.json() as Promise<TripResponse>;
}
