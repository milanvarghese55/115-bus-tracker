export type LatLon = {
  lat: number;
  lon: number;
};

export type TimedStop = LatLon & {
  when: number;
};

const EARTH_M = 6_371_000;

/** Great-circle distance in metres. Fine for snapping a bus to a nearby road. */
export function distanceMeters(a: LatLon, b: LatLon): number {
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDegrees(from: LatLon, to: LatLon): number {
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLon = ((to.lon - from.lon) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

type ShapePoint = LatLon & { along: number };

function toLatLon(point: [number, number]): LatLon {
  return { lat: point[0], lon: point[1] };
}

function withDistances(shape: [number, number][]): ShapePoint[] {
  const points: ShapePoint[] = [];
  let along = 0;
  for (let index = 0; index < shape.length; index += 1) {
    const current = toLatLon(shape[index]);
    if (index > 0) along += distanceMeters(toLatLon(shape[index - 1]), current);
    points.push({ ...current, along });
  }
  return points;
}

function projectOnSegment(
  point: LatLon,
  start: LatLon,
  end: LatLon,
): { lat: number; lon: number; t: number; dist: number } {
  const dx = end.lon - start.lon;
  const dy = end.lat - start.lat;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0
      ? 0
      : Math.min(
          1,
          Math.max(0, ((point.lon - start.lon) * dx + (point.lat - start.lat) * dy) / lengthSq),
        );
  const lat = start.lat + dy * t;
  const lon = start.lon + dx * t;
  return { lat, lon, t, dist: distanceMeters(point, { lat, lon }) };
}

/** Closest point on the polyline, plus how far that point sits from the start. */
export function snapToShape(
  point: LatLon,
  shape: [number, number][],
): { lat: number; lon: number; along: number } {
  if (shape.length === 0) return { ...point, along: 0 };
  if (shape.length === 1) return { ...toLatLon(shape[0]), along: 0 };

  const measured = withDistances(shape);
  let best = {
    lat: measured[0].lat,
    lon: measured[0].lon,
    along: 0,
    dist: distanceMeters(point, measured[0]),
  };

  for (let index = 1; index < measured.length; index += 1) {
    const start = measured[index - 1];
    const end = measured[index];
    const projected = projectOnSegment(point, start, end);
    if (projected.dist < best.dist) {
      best = {
        lat: projected.lat,
        lon: projected.lon,
        along: start.along + (end.along - start.along) * projected.t,
        dist: projected.dist,
      };
    }
  }

  return { lat: best.lat, lon: best.lon, along: best.along };
}

function pointAtDistance(shape: ShapePoint[], along: number): LatLon {
  if (shape.length === 0) return { lat: 0, lon: 0 };
  if (along <= 0) return { lat: shape[0].lat, lon: shape[0].lon };
  const last = shape[shape.length - 1];
  if (along >= last.along) return { lat: last.lat, lon: last.lon };

  for (let index = 1; index < shape.length; index += 1) {
    const start = shape[index - 1];
    const end = shape[index];
    if (along <= end.along) {
      const span = end.along - start.along;
      const t = span <= 0 ? 1 : (along - start.along) / span;
      return {
        lat: start.lat + (end.lat - start.lat) * t,
        lon: start.lon + (end.lon - start.lon) * t,
      };
    }
  }
  return { lat: last.lat, lon: last.lon };
}

function headingAt(shape: ShapePoint[], along: number): number | undefined {
  if (shape.length < 2) return undefined;
  const here = pointAtDistance(shape, along);
  const ahead = pointAtDistance(shape, Math.min(shape[shape.length - 1].along, along + 25));
  if (here.lat === ahead.lat && here.lon === ahead.lon) {
    const behind = pointAtDistance(shape, Math.max(0, along - 25));
    if (behind.lat === here.lat && behind.lon === here.lon) return undefined;
    return bearingDegrees(behind, here);
  }
  return bearingDegrees(here, ahead);
}

/**
 * Place a bus between two timed stops by walking the road shape, not the
 * straight line between the stops. Falls back to stop-to-stop interpolation
 * when the trip has no usable shape.
 */
export function interpolateAlongRoute(
  stops: TimedStop[],
  atMs: number,
  shape?: [number, number][],
): LatLon & { bearing?: number } {
  if (stops.length === 0) return { lat: 0, lon: 0 };
  if (stops.length === 1 || atMs <= stops[0].when) {
    const first = stops[0];
    const next = stops[1];
    return {
      lat: first.lat,
      lon: first.lon,
      bearing: next ? bearingDegrees(first, next) : undefined,
    };
  }
  const last = stops[stops.length - 1];
  if (atMs >= last.when) return { lat: last.lat, lon: last.lon };

  let previous = stops[0];
  let next = stops[1];
  for (let index = 1; index < stops.length; index += 1) {
    if (atMs <= stops[index].when) {
      previous = stops[index - 1];
      next = stops[index];
      break;
    }
  }

  const span = next.when - previous.when;
  const fraction = span <= 0 ? 1 : Math.min(1, Math.max(0, (atMs - previous.when) / span));

  if (shape && shape.length > 1) {
    const measured = withDistances(shape);
    const fromAlong = snapToShape(previous, shape).along;
    let toAlong = snapToShape(next, shape).along;
    if (toAlong < fromAlong) {
      // A noisy snap can land a later stop earlier on the line. Keep motion forward.
      toAlong = fromAlong;
    }
    const along = fromAlong + (toAlong - fromAlong) * fraction;
    const point = pointAtDistance(measured, along);
    return { ...point, bearing: headingAt(measured, along) };
  }

  return {
    lat: previous.lat + (next.lat - previous.lat) * fraction,
    lon: previous.lon + (next.lon - previous.lon) * fraction,
    bearing: bearingDegrees(previous, next),
  };
}
