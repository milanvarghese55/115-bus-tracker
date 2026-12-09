import { trimGtfsZip } from "../server/src/gtfs/trim.ts";

const zipPath = process.argv[2];
const outDir = process.argv[3] ?? "server/data/demo/gtfs";

if (!zipPath) {
  console.error("Usage: npm run trim-gtfs -- <GTFS_Realtime.zip> [output-dir]");
  process.exit(1);
}

const result = await trimGtfsZip(zipPath, outDir, (message) => console.log(message));
console.log(result);
