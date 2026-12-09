import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const repoRoot = path.resolve(here, "../..");
export const demoGtfsDir = path.join(repoRoot, "server/data/demo/gtfs");
export const demoSnapshotPath = path.join(repoRoot, "server/data/demo/realtime-snapshot.json");
export const cacheDir = path.join(repoRoot, ".cache");
