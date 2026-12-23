import type {
  EngineBoard,
  EngineDistribution,
  EngineEta,
  EngineReliability,
  EngineStatus,
} from "../../shared/engine.ts";

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const response = await fetch(path, { signal });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return null;
  }
}

export function getEngineStatus(signal?: AbortSignal): Promise<EngineStatus | null> {
  return getJson<EngineStatus>("/engine/api/status", signal);
}

export function getEngineDistribution(
  stopId: string,
  directionId: string,
  signal?: AbortSignal,
): Promise<EngineDistribution | null> {
  const params = new URLSearchParams({
    routeId: "115",
    stopId,
    directionId,
  });
  return getJson<EngineDistribution>(`/engine/api/distribution?${params}`, signal);
}

export function getEngineBoard(
  stopId: string,
  directionId: string,
  signal?: AbortSignal,
): Promise<EngineBoard | null> {
  const params = new URLSearchParams({ stopId, directionId });
  return getJson<EngineBoard>(`/engine/api/board?${params}`, signal);
}

export function getEngineEta(
  tripId: string,
  stopId: string,
  destinationStopId: string,
  serviceDate: string,
  signal?: AbortSignal,
): Promise<EngineEta | null> {
  const params = new URLSearchParams({ tripId, stopId, destinationStopId, serviceDate });
  return getJson<EngineEta>(`/engine/api/eta?${params}`, signal);
}

export function getEngineReliability(
  directionId: string,
  signal?: AbortSignal,
): Promise<EngineReliability | null> {
  const params = new URLSearchParams({ routeId: "115", directionId });
  return getJson<EngineReliability>(`/engine/api/reliability?${params}`, signal);
}
