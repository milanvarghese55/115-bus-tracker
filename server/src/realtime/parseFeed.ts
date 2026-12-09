import type {
  FeedMessage,
  StopScheduleRelationship,
  StopTimeUpdate,
  TripScheduleRelationship,
  TripUpdate,
  VehiclePosition,
} from "./types.ts";

/**
 * The NTA JSON feed follows the GTFS-Realtime protobuf JSON mapping.
 * Examples in the wild use both camelCase (`tripUpdate`) and snake_case
 * (`trip_update`), and relationship enums arrive as names or as integers.
 * This reader accepts all of those.
 */
export function parseFeed(payload: unknown): FeedMessage {
  const root = asRecord(payload);
  const entities = root ? asArray(root.entity) : [];
  const tripUpdates: TripUpdate[] = [];
  const vehicles: VehiclePosition[] = [];

  for (const entity of entities) {
    const record = asRecord(entity);
    if (!record) continue;
    const tripUpdate = asRecord(field(record, "tripUpdate", "trip_update"));
    if (tripUpdate) {
      const parsed = parseTripUpdate(tripUpdate);
      if (parsed) tripUpdates.push(parsed);
    }
    const vehicle = asRecord(field(record, "vehicle", "vehicle"));
    if (vehicle && !tripUpdate) {
      const parsed = parseVehicle(record, vehicle);
      if (parsed) vehicles.push(parsed);
    }
  }

  const header = root ? asRecord(field(root, "header", "header")) : null;
  const timestamp = header ? asNumber(field(header, "timestamp", "timestamp")) : undefined;
  return { timestamp, tripUpdates, vehicles };
}

function parseTripUpdate(tripUpdate: Record<string, unknown>): TripUpdate | null {
  const trip = asRecord(field(tripUpdate, "trip", "trip"));
  const tripId = trip ? asString(field(trip, "tripId", "trip_id")) : undefined;
  if (!tripId) return null;
  const updates = asArray(field(tripUpdate, "stopTimeUpdate", "stop_time_update"))
    .map((item) => parseStopTimeUpdate(asRecord(item)))
    .filter((item): item is StopTimeUpdate => item !== null);
  return {
    tripId,
    routeId: trip ? asString(field(trip, "routeId", "route_id")) : undefined,
    scheduleRelationship: tripRelationship(
      trip ? field(trip, "scheduleRelationship", "schedule_relationship") : undefined,
    ),
    stopTimeUpdates: updates,
  };
}

function parseStopTimeUpdate(record: Record<string, unknown> | null): StopTimeUpdate | null {
  if (!record) return null;
  const arrival = asRecord(field(record, "arrival", "arrival"));
  const departure = asRecord(field(record, "departure", "departure"));
  return {
    stopId: asString(field(record, "stopId", "stop_id")),
    stopSequence: asNumber(field(record, "stopSequence", "stop_sequence")),
    arrivalDelay: arrival ? asNumber(field(arrival, "delay", "delay")) : undefined,
    arrivalTime: arrival ? asUnix(field(arrival, "time", "time")) : undefined,
    departureDelay: departure ? asNumber(field(departure, "delay", "delay")) : undefined,
    departureTime: departure ? asUnix(field(departure, "time", "time")) : undefined,
    scheduleRelationship: stopRelationship(
      field(record, "scheduleRelationship", "schedule_relationship"),
    ),
  };
}

function parseVehicle(
  entity: Record<string, unknown>,
  vehicle: Record<string, unknown>,
): VehiclePosition | null {
  const position = asRecord(field(vehicle, "position", "position"));
  if (!position) return null;
  const latitude = asNumber(field(position, "latitude", "latitude"));
  const longitude = asNumber(field(position, "longitude", "longitude"));
  if (latitude === undefined || longitude === undefined) return null;
  const trip = asRecord(field(vehicle, "trip", "trip"));
  const descriptor = asRecord(field(vehicle, "vehicle", "vehicle"));
  const id =
    asString(field(entity, "id", "id")) ??
    (descriptor ? asString(field(descriptor, "id", "id")) : undefined) ??
    "vehicle";
  return {
    id,
    tripId: trip ? asString(field(trip, "tripId", "trip_id")) : undefined,
    routeId: trip ? asString(field(trip, "routeId", "route_id")) : undefined,
    latitude,
    longitude,
    bearing: asNumber(field(position, "bearing", "bearing")),
    label: descriptor ? asString(field(descriptor, "label", "label")) : undefined,
    timestamp: asUnix(field(vehicle, "timestamp", "timestamp")),
  };
}

function tripRelationship(value: unknown): TripScheduleRelationship {
  const text = enumName(value);
  if (text === "3" || text === "CANCELED" || text === "CANCELLED" || text === "DELETED")
    return "CANCELED";
  if (text === "1" || text === "ADDED") return "ADDED";
  if (text === "2" || text === "UNSCHEDULED") return "UNSCHEDULED";
  return "SCHEDULED";
}

function stopRelationship(value: unknown): StopScheduleRelationship {
  const text = enumName(value);
  if (text === "1" || text === "SKIPPED") return "SKIPPED";
  if (text === "2" || text === "NO_DATA") return "NO_DATA";
  return "SCHEDULED";
}

function enumName(value: unknown): string {
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.trim().toUpperCase();
  return "";
}

function field(record: Record<string, unknown>, camel: string, snake: string): unknown {
  if (camel in record) return record[camel];
  return record[snake];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string" && value.length > 0) return value;
  if (typeof value === "number") return String(value);
  return undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function asUnix(value: unknown): number | undefined {
  const numeric = asNumber(value);
  if (numeric === undefined) return undefined;
  // Protobuf JSON sometimes encodes int64 as a string of seconds.
  return numeric > 10_000_000_000 ? Math.floor(numeric / 1000) : numeric;
}
