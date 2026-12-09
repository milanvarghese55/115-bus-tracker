import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";
import { CsvParser, toCsv } from "./csv.ts";

const ROUTE_SHORT_NAMES = new Set(["115", "115C", "115X"]);
const MAX_SHAPE_POINTS = 160;

export type TrimResult = {
  routes: number;
  trips: number;
  stopTimes: number;
  stops: number;
  shapes: number;
};

type RouteRow = {
  routeId: string;
  agencyId: string;
  shortName: string;
  longName: string;
  type: string;
};

type TripRow = {
  routeId: string;
  serviceId: string;
  tripId: string;
  headsign: string;
  directionId: string;
  shapeId: string;
};

/**
 * Copy route 115, 115C and 115X out of a full NTA GTFS zip.
 * The national file is hundreds of megabytes; the app only needs this corridor.
 * Large members are streamed so stop_times.txt is never held whole in memory.
 */
export async function trimGtfsZip(
  zipPath: string,
  outDir: string,
  log: (message: string) => void = () => undefined,
): Promise<TrimResult> {
  const routes: RouteRow[] = [];
  const trips: TripRow[] = [];

  await readZip(zipPath, new Set(["routes.txt", "trips.txt"]), async (name, stream) => {
    if (name === "routes.txt") {
      await parseCsvStream(stream, (row) => {
        const shortName = (row.route_short_name ?? "").trim();
        if (!ROUTE_SHORT_NAMES.has(shortName)) return;
        routes.push({
          routeId: row.route_id,
          agencyId: row.agency_id ?? "",
          shortName,
          longName: row.route_long_name ?? "",
          type: row.route_type ?? "3",
        });
      });
      return;
    }
    const routeIds = new Set(routes.map((route) => route.routeId));
    if (routeIds.size === 0) {
      throw new Error("trips.txt appeared before routes.txt; this zip layout is not supported");
    }
    await parseCsvStream(stream, (row) => {
      if (!routeIds.has(row.route_id)) return;
      trips.push({
        routeId: row.route_id,
        serviceId: row.service_id ?? "",
        tripId: row.trip_id,
        headsign: row.trip_headsign ?? "",
        directionId: row.direction_id ?? "",
        shapeId: row.shape_id ?? "",
      });
    });
  });

  if (routes.length === 0 || trips.length === 0) {
    throw new Error("No route 115 trips found in this GTFS zip");
  }

  const tripIds = new Set(trips.map((trip) => trip.tripId));
  const serviceIds = new Set(trips.map((trip) => trip.serviceId));
  const shapeIds = new Set(trips.map((trip) => trip.shapeId).filter(Boolean));
  const agencyIds = new Set(routes.map((route) => route.agencyId).filter(Boolean));
  const stopIds = new Set<string>();
  const stopTimeRows: string[][] = [];
  const shapePoints = new Map<string, { seq: number; lat: string; lon: string }[]>();
  const stops = new Map<string, string[]>();
  const calendarRows: string[][] = [];
  const calendarDateRows: string[][] = [];
  const agencyRows: string[][] = [];
  const feedRows: string[][] = [];

  log(`Keeping ${routes.length} routes and ${trips.length} trips`);

  await readZip(
    zipPath,
    new Set([
      "stop_times.txt",
      "shapes.txt",
      "stops.txt",
      "calendar.txt",
      "calendar_dates.txt",
      "agency.txt",
      "feed_info.txt",
    ]),
    async (name, stream) => {
      if (name === "stop_times.txt") {
        let seen = 0;
        await parseCsvStream(stream, (row) => {
          seen += 1;
          if (seen % 2_000_000 === 0) log(`Scanned ${seen} stop times`);
          if (!tripIds.has(row.trip_id)) return;
          stopIds.add(row.stop_id);
          stopTimeRows.push([
            row.trip_id,
            row.arrival_time ?? "",
            row.departure_time ?? "",
            row.stop_id,
            row.stop_sequence ?? "",
          ]);
        });
        return;
      }
      if (name === "shapes.txt") {
        await parseCsvStream(stream, (row) => {
          if (!shapeIds.has(row.shape_id)) return;
          const list = shapePoints.get(row.shape_id);
          const point = {
            seq: Number(row.shape_pt_sequence ?? 0),
            lat: roundCoord(row.shape_pt_lat ?? ""),
            lon: roundCoord(row.shape_pt_lon ?? ""),
          };
          if (list) list.push(point);
          else shapePoints.set(row.shape_id, [point]);
        });
        return;
      }
      if (name === "stops.txt") {
        await parseCsvStream(stream, (row) => {
          stops.set(row.stop_id, [
            row.stop_id,
            row.stop_code ?? "",
            row.stop_name ?? "",
            roundCoord(row.stop_lat ?? ""),
            roundCoord(row.stop_lon ?? ""),
          ]);
        });
        return;
      }
      if (name === "calendar.txt") {
        await parseCsvStream(stream, (row) => {
          if (!serviceIds.has(row.service_id)) return;
          calendarRows.push([
            row.service_id,
            row.monday ?? "0",
            row.tuesday ?? "0",
            row.wednesday ?? "0",
            row.thursday ?? "0",
            row.friday ?? "0",
            row.saturday ?? "0",
            row.sunday ?? "0",
            row.start_date ?? "",
            row.end_date ?? "",
          ]);
        });
        return;
      }
      if (name === "calendar_dates.txt") {
        await parseCsvStream(stream, (row) => {
          if (!serviceIds.has(row.service_id)) return;
          calendarDateRows.push([row.service_id, row.date ?? "", row.exception_type ?? ""]);
        });
        return;
      }
      if (name === "agency.txt") {
        await parseCsvStream(stream, (row) => {
          if (agencyIds.size > 0 && !agencyIds.has(row.agency_id)) return;
          agencyRows.push([
            row.agency_id ?? "",
            row.agency_name ?? "",
            row.agency_url ?? "",
            row.agency_timezone ?? "Europe/Dublin",
          ]);
        });
        return;
      }
      if (name === "feed_info.txt") {
        await parseCsvStream(stream, (row) => {
          feedRows.push([
            row.feed_publisher_name ?? "",
            row.feed_publisher_url ?? "",
            row.feed_lang ?? "",
            row.feed_start_date ?? "",
            row.feed_end_date ?? "",
            row.feed_version ?? "",
          ]);
        });
      }
    },
  );

  const stopRows = [...stopIds]
    .filter((id) => stops.has(id))
    .sort()
    .map((id) => stops.get(id) as string[]);
  const shapeRows: string[][] = [];
  for (const [shapeId, points] of shapePoints) {
    points.sort((a, b) => a.seq - b.seq);
    downsample(points, MAX_SHAPE_POINTS).forEach((point, index) => {
      shapeRows.push([shapeId, point.lat, point.lon, String(index + 1)]);
    });
  }

  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(
    path.join(outDir, "agency.txt"),
    toCsv(["agency_id", "agency_name", "agency_url", "agency_timezone"], agencyRows),
  );
  await fs.writeFile(
    path.join(outDir, "feed_info.txt"),
    toCsv(
      [
        "feed_publisher_name",
        "feed_publisher_url",
        "feed_lang",
        "feed_start_date",
        "feed_end_date",
        "feed_version",
      ],
      feedRows,
    ),
  );
  await fs.writeFile(
    path.join(outDir, "routes.txt"),
    toCsv(
      ["route_id", "agency_id", "route_short_name", "route_long_name", "route_type"],
      routes.map((route) => [
        route.routeId,
        route.agencyId,
        route.shortName,
        route.longName,
        route.type,
      ]),
    ),
  );
  await fs.writeFile(
    path.join(outDir, "trips.txt"),
    toCsv(
      ["route_id", "service_id", "trip_id", "trip_headsign", "direction_id", "shape_id"],
      trips.map((trip) => [
        trip.routeId,
        trip.serviceId,
        trip.tripId,
        trip.headsign,
        trip.directionId,
        trip.shapeId,
      ]),
    ),
  );
  await fs.writeFile(
    path.join(outDir, "stops.txt"),
    toCsv(["stop_id", "stop_code", "stop_name", "stop_lat", "stop_lon"], stopRows),
  );
  await fs.writeFile(
    path.join(outDir, "stop_times.txt"),
    toCsv(["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"], stopTimeRows),
  );
  await fs.writeFile(
    path.join(outDir, "calendar.txt"),
    toCsv(
      [
        "service_id",
        "monday",
        "tuesday",
        "wednesday",
        "thursday",
        "friday",
        "saturday",
        "sunday",
        "start_date",
        "end_date",
      ],
      calendarRows,
    ),
  );
  await fs.writeFile(
    path.join(outDir, "calendar_dates.txt"),
    toCsv(["service_id", "date", "exception_type"], calendarDateRows),
  );
  await fs.writeFile(
    path.join(outDir, "shapes.txt"),
    toCsv(["shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"], shapeRows),
  );

  const result: TrimResult = {
    routes: routes.length,
    trips: trips.length,
    stopTimes: stopTimeRows.length,
    stops: stopRows.length,
    shapes: shapePoints.size,
  };
  await fs.writeFile(
    path.join(outDir, "manifest.json"),
    `${JSON.stringify({ ...result, trimmedAt: new Date().toISOString() }, null, 2)}\n`,
  );
  log(
    `Wrote ${result.trips} trips, ${result.stopTimes} stop times and ${result.stops} stops to ${outDir}`,
  );
  return result;
}

export function downsample<T>(points: T[], maxPoints: number): T[] {
  if (maxPoints < 2 || points.length <= maxPoints) return points;
  const kept: T[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let index = 0; index < maxPoints; index += 1) {
    kept.push(points[Math.round(index * step)]);
  }
  return kept;
}

export async function downloadToFile(url: string, destination: string): Promise<void> {
  const response = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok || !response.body) {
    throw new Error(`GTFS download failed (${response.status})`);
  }
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await pipeline(
    Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
    createWriteStream(destination),
  );
}

function roundCoord(value: string): string {
  const number = Number(value);
  if (!Number.isFinite(number)) return value;
  return number.toFixed(6);
}

async function readZip(
  zipPath: string,
  wanted: Set<string>,
  onFile: (name: string, stream: Readable) => Promise<void>,
): Promise<void> {
  const zip = await openZip(zipPath);
  try {
    await new Promise<void>((resolve, reject) => {
      zip.on("error", reject);
      zip.on("end", resolve);
      zip.on("entry", (entry: yauzl.Entry) => {
        const name = entry.fileName.split("/").pop() ?? entry.fileName;
        // Skip compressed members we do not need. Opening them would unpack
        // the national stop_times file, which is most of the zip.
        if (entry.fileName.endsWith("/") || !wanted.has(name)) {
          zip.readEntry();
          return;
        }
        zip.openReadStream(entry, (error, stream) => {
          if (error || !stream) {
            reject(error ?? new Error(`Could not read ${entry.fileName}`));
            return;
          }
          onFile(name, stream).then(
            () => zip.readEntry(),
            (err: unknown) => reject(err),
          );
        });
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
}

function openZip(zipPath: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) reject(error ?? new Error("Could not open zip"));
      else resolve(zip);
    });
  });
}

async function parseCsvStream(
  stream: Readable,
  onRow: (row: Record<string, string>) => void,
): Promise<void> {
  const parser = new CsvParser(onRow);
  const decoder = new TextDecoder("utf-8");
  for await (const chunk of stream) {
    parser.push(decoder.decode(chunk as Buffer, { stream: true }));
  }
  parser.push(decoder.decode());
  parser.end();
}
