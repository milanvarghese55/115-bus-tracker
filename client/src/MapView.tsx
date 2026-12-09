import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { RouteLineDto, StopDto, VehicleDto } from "../../shared/api.ts";

type Props = {
  lines: RouteLineDto[];
  stops: StopDto[];
  vehicles: VehicleDto[];
  selectedStopId: string;
};

type MapHandles = {
  map: L.Map;
  routes: L.LayerGroup;
  stops: L.LayerGroup;
  buses: L.LayerGroup;
};

export function MapView({ lines, stops, vehicles, selectedStopId }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const handles = useRef<MapHandles | null>(null);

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
        color: line.routeShortName === "115" ? "#c4161c" : "#8a8175",
        weight: line.routeShortName === "115" ? 4 : 2,
        opacity: 0.8,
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
    vehicles.forEach((vehicle, index) => {
      // Nudge each badge so two buses at the same stop don't sit on top of each other.
      const shift = index * 14;
      const marker = L.marker([vehicle.latitude, vehicle.longitude], {
        icon: L.divIcon({
          className: `bus-icon bus-${vehicle.routeShortName ?? "115"}`,
          html: `<span style="transform: translate(${shift}px, ${-shift}px)">${vehicle.routeShortName ?? "115"}</span>`,
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        }),
        zIndexOffset: 800 + index,
      });
      const title = [vehicle.routeShortName, vehicle.headsign].filter(Boolean).join(" to ");
      if (title) marker.bindTooltip(title, { direction: "top", offset: [0, -12] });
      marker.addTo(current.buses);
    });
  }, [vehicles]);

  return (
    <div ref={host} className="map" role="img" aria-label="Map of route 115 stops and buses" />
  );
}
