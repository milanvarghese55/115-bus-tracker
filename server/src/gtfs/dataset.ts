import fs from "node:fs";
import path from "node:path";
import { parseCsv } from "./csv.ts";
import type { Weekday } from "../../../shared/time.ts";

export type Route = {
  routeId: string;
  agencyId: string;
  shortName: string;
  longName: string;
  type: string;
};

export type Stop = {
  stopId: string;
  code: string;
  name: string;
  lat: number;
  lon: number;
};

export type Trip = {
  tripId: string;
  routeId: string;
  serviceId: string;
  headsign: string;
  directionId: string;
  shapeId: string;
};

export type StopTime = {
  tripId: string;
  arrivalTime: string;
  departureTime: string;
  stopId: string;
  stopSequence: number;
};

export type Calendar = {
  serviceId: string;
  days: Record<Weekday, boolean>;
  startDate: string;
  endDate: string;
};

export type CalendarDate = {
  serviceId: string;
  date: string;
  exceptionType: 1 | 2;
};

export type RouteLine = {
  routeId: string;
  routeShortName: string;
  directionId: string;
  points: [number, number][];
};

export type GtfsDataset = {
  timezone: string;
  agencyName: string;
  feedVersion: string;
  feedStartDate: string;
  feedEndDate: string;
  routes: Map<string, Route>;
  stops: Map<string, Stop>;
  trips: Map<string, Trip>;
  stopTimesByTrip: Map<string, StopTime[]>;
  stopTimesByStop: Map<string, StopTime[]>;
  lastSequence: Map<string, number>;
  calendars: Map<string, Calendar>;
  calendarDates: Map<string, CalendarDate[]>;
  shapes: Map<string, [number, number][]>;
  routeLines: RouteLine[];
  stopsByDirection: Map<string, Stop[]>;
};

export type GtfsFiles = {
  agency?: string;
  feedInfo?: string;
  routes: string;
  stops: string;
  trips: string;
  stopTimes: string;
  calendar?: string;
  calendarDates?: string;
  shapes?: string;
};

const WEEKDAYS: Weekday[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

export function loadGtfsDirectory(dir: string): GtfsDataset {
  const read = (name: string) => fs.readFileSync(path.join(dir, name), "utf8");
  const optional = (name: string) => {
    const file = path.join(dir, name);
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  };
  return buildDataset({
    agency: optional("agency.txt"),
    feedInfo: optional("feed_info.txt"),
    routes: read("routes.txt"),
    stops: read("stops.txt"),
    trips: read("trips.txt"),
    stopTimes: read("stop_times.txt"),
    calendar: optional("calendar.txt"),
    calendarDates: optional("calendar_dates.txt"),
    shapes: optional("shapes.txt"),
  });
}

export function buildDataset(files: GtfsFiles): GtfsDataset {
  const routes = new Map<string, Route>();
  for (const row of parseCsv(files.routes)) {
    if (!row.route_id) continue;
    routes.set(row.route_id, {
      routeId: row.route_id,
      agencyId: row.agency_id ?? "",
      shortName: row.route_short_name ?? "",
      longName: row.route_long_name ?? "",
      type: row.route_type ?? "",
    });
  }

  const stops = new Map<string, Stop>();
  for (const row of parseCsv(files.stops)) {
    if (!row.stop_id) continue;
    const lat = Number(row.stop_lat);
    const lon = Number(row.stop_lon);
    stops.set(row.stop_id, {
      stopId: row.stop_id,
      code: row.stop_code ?? "",
      name: row.stop_name ?? row.stop_id,
      lat: Number.isFinite(lat) ? lat : 0,
      lon: Number.isFinite(lon) ? lon : 0,
    });
  }

  const trips = new Map<string, Trip>();
  for (const row of parseCsv(files.trips)) {
    if (!row.trip_id) continue;
    trips.set(row.trip_id, {
      tripId: row.trip_id,
      routeId: row.route_id ?? "",
      serviceId: row.service_id ?? "",
      headsign: row.trip_headsign ?? "",
      directionId: row.direction_id ?? "",
      shapeId: row.shape_id ?? "",
    });
  }

  const stopTimesByTrip = new Map<string, StopTime[]>();
  const stopTimesByStop = new Map<string, StopTime[]>();
  const lastSequence = new Map<string, number>();
  for (const row of parseCsv(files.stopTimes)) {
    if (!row.trip_id || !row.stop_id) continue;
    const stopTime: StopTime = {
      tripId: row.trip_id,
      arrivalTime: row.arrival_time ?? "",
      departureTime: row.departure_time ?? "",
      stopId: row.stop_id,
      stopSequence: Number(row.stop_sequence ?? 0),
    };
    const byTrip = stopTimesByTrip.get(stopTime.tripId);
    if (byTrip) byTrip.push(stopTime);
    else stopTimesByTrip.set(stopTime.tripId, [stopTime]);
    const byStop = stopTimesByStop.get(stopTime.stopId);
    if (byStop) byStop.push(stopTime);
    else stopTimesByStop.set(stopTime.stopId, [stopTime]);
    const previous = lastSequence.get(stopTime.tripId) ?? -1;
    if (stopTime.stopSequence > previous) lastSequence.set(stopTime.tripId, stopTime.stopSequence);
  }
  for (const list of stopTimesByTrip.values()) {
    list.sort((a, b) => a.stopSequence - b.stopSequence);
  }

  const calendars = new Map<string, Calendar>();
  for (const row of parseCsv(files.calendar ?? "")) {
    if (!row.service_id) continue;
    const days = {} as Record<Weekday, boolean>;
    for (const day of WEEKDAYS) days[day] = row[day] === "1";
    calendars.set(row.service_id, {
      serviceId: row.service_id,
      days,
      startDate: row.start_date ?? "",
      endDate: row.end_date ?? "",
    });
  }

  const calendarDates = new Map<string, CalendarDate[]>();
  for (const row of parseCsv(files.calendarDates ?? "")) {
    if (!row.service_id || !row.date) continue;
    const exceptionType = row.exception_type === "2" ? 2 : 1;
    const entry: CalendarDate = {
      serviceId: row.service_id,
      date: row.date,
      exceptionType,
    };
    const list = calendarDates.get(entry.serviceId);
    if (list) list.push(entry);
    else calendarDates.set(entry.serviceId, [entry]);
  }

  const shapes = parseShapes(files.shapes ?? "");
  const agencyRows = parseCsv(files.agency ?? "");
  const feedRows = parseCsv(files.feedInfo ?? "");
  const agency = agencyRows.find((row) => row.agency_id === "2") ?? agencyRows[0];
  const feed = feedRows[0];

  const dataset: GtfsDataset = {
    timezone: agency?.agency_timezone || "Europe/Dublin",
    agencyName: agency?.agency_name || "Bus Éireann",
    feedVersion: feed?.feed_version ?? "",
    feedStartDate: feed?.feed_start_date ?? "",
    feedEndDate: feed?.feed_end_date ?? "",
    routes,
    stops,
    trips,
    stopTimesByTrip,
    stopTimesByStop,
    lastSequence,
    calendars,
    calendarDates,
    shapes,
    routeLines: [],
    stopsByDirection: new Map(),
  };
  dataset.routeLines = buildRouteLines(dataset, shapes);
  dataset.stopsByDirection = buildStopsByDirection(dataset);
  return dataset;
}

function parseShapes(text: string): Map<string, [number, number][]> {
  const grouped = new Map<string, { seq: number; lat: number; lon: number }[]>();
  for (const row of parseCsv(text)) {
    if (!row.shape_id) continue;
    const lat = Number(row.shape_pt_lat);
    const lon = Number(row.shape_pt_lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const point = { seq: Number(row.shape_pt_sequence ?? 0), lat, lon };
    const list = grouped.get(row.shape_id);
    if (list) list.push(point);
    else grouped.set(row.shape_id, [point]);
  }
  const shapes = new Map<string, [number, number][]>();
  for (const [id, points] of grouped) {
    points.sort((a, b) => a.seq - b.seq);
    shapes.set(
      id,
      points.map((point) => [point.lat, point.lon]),
    );
  }
  return shapes;
}

function buildRouteLines(
  dataset: GtfsDataset,
  shapes: Map<string, [number, number][]>,
): RouteLine[] {
  const lines: RouteLine[] = [];
  const seen = new Set<string>();
  for (const route of dataset.routes.values()) {
    for (const directionId of ["0", "1"]) {
      const key = `${route.routeId}:${directionId}`;
      if (seen.has(key)) continue;
      let bestTrip: Trip | undefined;
      let bestLength = 0;
      for (const trip of dataset.trips.values()) {
        if (trip.routeId !== route.routeId || trip.directionId !== directionId) continue;
        const length = dataset.stopTimesByTrip.get(trip.tripId)?.length ?? 0;
        if (length > bestLength) {
          bestLength = length;
          bestTrip = trip;
        }
      }
      if (!bestTrip) continue;
      seen.add(key);
      const shaped = bestTrip.shapeId ? shapes.get(bestTrip.shapeId) : undefined;
      const points = shaped && shaped.length > 1 ? shaped : stopPolyline(dataset, bestTrip.tripId);
      if (points.length > 1) {
        lines.push({
          routeId: route.routeId,
          routeShortName: route.shortName,
          directionId,
          points,
        });
      }
    }
  }
  return lines;
}

function stopPolyline(dataset: GtfsDataset, tripId: string): [number, number][] {
  const points: [number, number][] = [];
  for (const stopTime of dataset.stopTimesByTrip.get(tripId) ?? []) {
    const stop = dataset.stops.get(stopTime.stopId);
    if (!stop || (stop.lat === 0 && stop.lon === 0)) continue;
    const last = points[points.length - 1];
    if (last && last[0] === stop.lat && last[1] === stop.lon) continue;
    points.push([stop.lat, stop.lon]);
  }
  return points;
}

function buildStopsByDirection(dataset: GtfsDataset): Map<string, Stop[]> {
  const result = new Map<string, Stop[]>();
  for (const directionId of ["0", "1"]) {
    const seen = new Set<string>();
    const ordered: Stop[] = [];
    const addTrip = (trip: Trip) => {
      for (const stopTime of dataset.stopTimesByTrip.get(trip.tripId) ?? []) {
        if (seen.has(stopTime.stopId)) continue;
        const stop = dataset.stops.get(stopTime.stopId);
        if (!stop) continue;
        seen.add(stopTime.stopId);
        ordered.push(stop);
      }
    };

    let spine: Trip | undefined;
    let spineLength = 0;
    for (const trip of dataset.trips.values()) {
      if (trip.directionId !== directionId) continue;
      if (dataset.routes.get(trip.routeId)?.shortName !== "115") continue;
      const length = dataset.stopTimesByTrip.get(trip.tripId)?.length ?? 0;
      if (length > spineLength) {
        spineLength = length;
        spine = trip;
      }
    }
    if (spine) addTrip(spine);
    for (const trip of dataset.trips.values()) {
      if (trip.directionId === directionId) addTrip(trip);
    }
    result.set(directionId, ordered);
  }
  return result;
}
