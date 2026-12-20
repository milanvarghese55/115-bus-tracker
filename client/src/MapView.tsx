import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { RouteLineDto, StopDto, VehicleDto } from "../../shared/api.ts";

type Props = {
  lines: RouteLineDto[];
  stops: StopDto[];
  vehicles: VehicleDto[];
  selectedStopId: string;
  selectedTripId: string | null;
  onSelectVehicle: (tripId: string) => void;
};

type MapHandles = {
  map: L.Map;
  routes: L.LayerGroup;
  stops: L.LayerGroup;
  buses: L.LayerGroup;
};

export function MapView({
  lines,
  stops,
  vehicles,
  selectedStopId,
  selectedTripId,
  onSelectVehicle,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const handles = useRef<MapHandles | null>(null);
  const onSelectRef = useRef(onSelectVehicle);
  onSelectRef.current = onSelectVehicle;

  useEffect(() => {
    if (!host.current || handles.current) return;
    const map = L.map(host.current, { scrollWheelZoom: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    handles.current = {
      map,
      routes: L.layerGroup().addTo(map),
      stops: L.layerGroup().addTo(map),
      buses: L.layerGroup().addTo(map),
    };
    return () => {
      map.remove();
      handles.current = null;
    };
  }, []);

  useEffect(() => {
    const current = handles.current;
    if (!current) return;
    current.routes.clearLayers();
    current.stops.clearLayers();
    for (const line of lines) {
      L.polyline(line.points, {
        color: line.routeShortName === "115" ? "#c4161c" : "#5c564c",
        weight: line.routeShortName === "115" ? 4 : 3,
        opacity: 0.85,
        dashArray: line.routeShortName === "115" ? undefined : "5 7",
      }).addTo(current.routes);
    }
    for (const stop of stops) {
      const selected = stop.stopId === selectedStopId;
      const marker = L.marker([stop.lat, stop.lon], {
        icon: L.divIcon({
          className: selected ? "stop-icon selected" : "stop-icon",
          iconSize: selected ? [16, 16] : [10, 10],
          iconAnchor: selected ? [8, 8] : [5, 5],
        }),
        zIndexOffset: selected ? 400 : 0,
      });
      marker.bindTooltip(stop.displayName, { direction: "top", offset: [0, -8] });
      marker.addTo(current.stops);
    }
    if (stops.length > 0) {
      current.map.fitBounds(
        L.latLngBounds(stops.map((stop) => [stop.lat, stop.lon] as [number, number])),
        { padding: [28, 28] },
      );
    }
    current.map.invalidateSize();
  }, [lines, stops, selectedStopId]);

  useEffect(() => {
    const current = handles.current;
    if (!current) return;
    current.buses.clearLayers();
    const seen = new Map<string, number>();
    vehicles.forEach((vehicle, index) => {
      const selected = Boolean(vehicle.tripId && vehicle.tripId === selectedTripId);
      const key = `${vehicle.latitude.toFixed(5)},${vehicle.longitude.toFixed(5)}`;
      const overlap = seen.get(key) ?? 0;
      seen.set(key, overlap + 1);
      const shift = overlap * 34;
      const route = vehicle.routeShortName ?? "115";
      const size = selected ? 44 : 36;
      const marker = L.marker([vehicle.latitude, vehicle.longitude], {
        icon: L.divIcon({
          className: `bus-icon bus-${route}${selected ? " selected" : ""}`,
          html: `<span>${route}</span>`,
          iconSize: [size, size],
          iconAnchor: [size / 2 - shift, size / 2 + shift],
        }),
        zIndexOffset: selected ? 1200 : 800 + index,
      });
      const title = [vehicle.routeShortName, vehicle.headsign].filter(Boolean).join(" to ");
      if (title) {
        marker.bindTooltip(title, { direction: "top", offset: [0, -14] });
        marker.bindPopup(
          `<strong>${escapeHtml(vehicle.routeShortName ?? "115")}</strong> to ${escapeHtml(
            vehicle.headsign ?? "destination",
          )}`,
        );
      }
      if (vehicle.tripId) {
        marker.on("click", () => onSelectRef.current(vehicle.tripId as string));
      }
      marker.addTo(current.buses);
      if (selected) {
        current.map.panTo([vehicle.latitude, vehicle.longitude], { animate: true });
      }
    });
  }, [vehicles, selectedTripId]);

  return (
    <div ref={host} className="map" role="img" aria-label="Map of route 115 stops and buses" />
  );
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
