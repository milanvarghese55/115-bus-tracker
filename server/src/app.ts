import fs from "node:fs";
import path from "node:path";
import express, { type Express } from "express";
import { buildBoard, buildMeta, type BoardSource } from "./board.ts";
import { repoRoot } from "./paths.ts";
import { buildTrip } from "./trip.ts";

export function createApp(source: BoardSource): Express {
  const app = express();
  app.disable("x-powered-by");

  app.get("/api/health", (_request, response) => {
    response.json({ ok: true, mode: source.mode });
  });

  app.get("/api/meta", (_request, response) => {
    response.set("Cache-Control", "no-store");
    response.json(buildMeta(source));
  });

  app.get("/api/departures", (request, response) => {
    const stopId = typeof request.query.stopId === "string" ? request.query.stopId : "";
    const directionId = request.query.directionId === "0" ? "0" : "1";
    const board = buildBoard(source, stopId, directionId);
    if (!board) {
      response.status(404).json({ error: "Unknown stop" });
      return;
    }
    response.set("Cache-Control", "no-store");
    response.json(board);
  });

  app.use("/engine", async (request, response) => {
    const engineUrl = (process.env.ENGINE_URL ?? "http://127.0.0.1:8080").replace(/\/$/, "");
    try {
      const target = `${engineUrl}${request.originalUrl}`;
      const upstream = await fetch(target);
      const body = await upstream.text();
      response.status(upstream.status);
      const contentType = upstream.headers.get("content-type");
      if (contentType) response.set("Content-Type", contentType);
      response.send(body);
    } catch {
      response.status(503).json({ error: "engine_unavailable" });
    }
  });

  app.get("/api/trip", (request, response) => {
    const tripId = typeof request.query.tripId === "string" ? request.query.tripId : "";
    const stopId = typeof request.query.stopId === "string" ? request.query.stopId : "";
    const serviceDate =
      typeof request.query.serviceDate === "string" ? request.query.serviceDate : "";
    const trip = buildTrip(source, { tripId, stopId, serviceDate });
    if (!trip) {
      response.status(404).json({ error: "Unknown trip" });
      return;
    }
    response.set("Cache-Control", "no-store");
    response.json(trip);
  });

  const clientDist = path.join(repoRoot, "dist/client");
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.use((request, response, next) => {
      if (request.method !== "GET" || request.path.startsWith("/api")) {
        next();
        return;
      }
      response.sendFile(path.join(clientDist, "index.html"), (error) => {
        if (error) next();
      });
    });
  }

  return app;
}
