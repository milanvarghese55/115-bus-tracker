import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadGtfsDirectory } from "./dataset.ts";
import { downsample, trimGtfsZip } from "./trim.ts";

describe("downsample", () => {
  it("keeps the ends and evenly spaced points in between", () => {
    expect(downsample([0, 1, 2, 3, 4], 3)).toEqual([0, 2, 4]);
    expect(downsample([0, 1], 10)).toEqual([0, 1]);
  });
});

describe("trimGtfsZip", () => {
  it("keeps route 115 and drops everything else", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gtfs-115-"));
    const source = path.join(root, "src");
    fs.mkdirSync(source);
    fs.writeFileSync(
      path.join(source, "routes.txt"),
      "route_id,agency_id,route_short_name,route_long_name,route_type\n2_115,2,115,Dublin - Mullingar,3\n2_999,2,999,Somewhere else,3\n",
    );
    fs.writeFileSync(
      path.join(source, "trips.txt"),
      "route_id,service_id,trip_id,trip_headsign,direction_id,shape_id\n2_115,week,t1,Dublin,1,sh1\n2_999,week,t9,Nowhere,0,sh9\n",
    );
    fs.writeFileSync(
      path.join(source, "stops.txt"),
      "stop_id,stop_code,stop_name,stop_lat,stop_lon\nENF,103381,Enfield,53.414068,-6.827825\nMAY,103431,Maynooth University,53.382,-6.599\n",
    );
    fs.writeFileSync(
      path.join(source, "stop_times.txt"),
      "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nt1,08:00:00,08:00:00,ENF,1\nt1,08:20:00,08:20:00,MAY,2\nt9,08:00:00,08:00:00,ENF,1\n",
    );
    fs.writeFileSync(
      path.join(source, "calendar.txt"),
      "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nweek,1,1,1,1,1,1,1,20260101,20261231\n",
    );
    fs.writeFileSync(
      path.join(source, "agency.txt"),
      "agency_id,agency_name,agency_url,agency_timezone\n2,Bus Éireann,https://buseireann.ie,Europe/Dublin\n",
    );
    const shape = ["shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence"];
    for (let index = 0; index < 5; index += 1) {
      shape.push(`sh1,53.4${index},-6.8${index},${index}`);
    }
    shape.push("sh9,52, -7,1");
    fs.writeFileSync(path.join(source, "shapes.txt"), `${shape.join("\n")}\n`);

    const zipPath = path.join(root, "feed.zip");
    execFileSync("zip", [
      "-q",
      "-j",
      zipPath,
      ...[
        "routes.txt",
        "trips.txt",
        "stops.txt",
        "stop_times.txt",
        "calendar.txt",
        "agency.txt",
        "shapes.txt",
      ].map((name) => path.join(source, name)),
    ]);

    const outDir = path.join(root, "out");
    const result = await trimGtfsZip(zipPath, outDir);
    expect(result).toMatchObject({ routes: 1, trips: 1, stopTimes: 2, stops: 2, shapes: 1 });

    const dataset = loadGtfsDirectory(outDir);
    expect([...dataset.routes.values()].map((route) => route.shortName)).toEqual(["115"]);
    expect(dataset.trips.has("t9")).toBe(false);
    expect(dataset.agencyName).toBe("Bus Éireann");
    expect(dataset.routeLines[0].points.length).toBeGreaterThan(1);
  });
});
