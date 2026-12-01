import type { Coordinate } from './types';
import { addLocalSeconds, validDepartureLocal } from './schedule';
import { addZonedSeconds, validTimeZone } from './zonedTime';

const RADIUS = 6_371_008.8;
/** Keep samples far enough apart that a short ride still sends only its start. */
const MIN_GAP_METRES = 10_000;
const MAX_SAMPLES = 5;

export interface WeatherSample {
  coordinate: Coordinate;
  distanceMetres: number;
  atLocal: string;
}

interface Leg {
  a: Coordinate;
  b: Coordinate;
  start: number;
  length: number;
}

function finitePoint(point: Coordinate): boolean {
  return (
    Array.isArray(point) &&
    point.length >= 2 &&
    Number.isFinite(point[0]) &&
    Number.isFinite(point[1]) &&
    Math.abs(point[0]) <= 180 &&
    Math.abs(point[1]) <= 90
  );
}

function metres(a: Coordinate, b: Coordinate): number {
  const lat1 = (a[1] * Math.PI) / 180;
  const lat2 = (b[1] * Math.PI) / 180;
  const dLat = lat2 - lat1;
  let dLon = ((b[0] - a[0]) * Math.PI) / 180;
  if (dLon > Math.PI) dLon -= 2 * Math.PI;
  if (dLon < -Math.PI) dLon += 2 * Math.PI;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

function roundPoint(point: Coordinate): Coordinate {
  return [Math.round(point[0] * 1000) / 1000, Math.round(point[1] * 1000) / 1000];
}

function between(a: Coordinate, b: Coordinate, fraction: number): Coordinate {
  let dLon = b[0] - a[0];
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  let longitude = a[0] + dLon * fraction;
  if (longitude > 180) longitude -= 360;
  if (longitude < -180) longitude += 360;
  return [longitude, a[1] + (b[1] - a[1]) * fraction];
}

function legsOf(segments: Coordinate[][]): Leg[] {
  const legs: Leg[] = [];
  let total = 0;
  for (const segment of segments) {
    if (!Array.isArray(segment)) continue;
    for (let index = 1; index < segment.length; index++) {
      const a = segment[index - 1];
      const b = segment[index];
      if (!finitePoint(a) || !finitePoint(b)) continue;
      const length = metres(a, b);
      if (length < 1) continue;
      legs.push({ a, b, start: total, length });
      total += length;
    }
  }
  return legs;
}

function pointAt(legs: Leg[], distance: number): Coordinate {
  const last = legs.at(-1)!;
  if (distance <= 0) return legs[0].a;
  if (distance >= last.start + last.length) return last.b;
  const leg = legs.find((item) => item.start + item.length >= distance) ?? last;
  const fraction = leg.length === 0 ? 0 : (distance - leg.start) / leg.length;
  return between(leg.a, leg.b, Math.min(1, Math.max(0, fraction)));
}

function localClock(departure: string, seconds: number, timeZone?: string): string | null {
  if (timeZone && validTimeZone(timeZone)) {
    const clock = addZonedSeconds(departure, seconds, timeZone);
    return clock && typeof clock === 'object' ? clock.local : null;
  }
  return addLocalSeconds(departure, seconds);
}

/** Up to five points from the start to the finish, at least 10 km apart.
 * Times follow the moving estimate and do not include waypoint pauses.
 * A short route, or a route without a moving estimate, keeps only the start.
 */
export function weatherSamples(
  segments: Coordinate[][],
  departure: string | undefined,
  movingSeconds: number | null,
  timeZone?: string,
): WeatherSample[] {
  if (!validDepartureLocal(departure) || !Array.isArray(segments)) return [];
  const first = segments.flat().find(finitePoint);
  if (!first) return [];
  const startLocal = localClock(departure, 0, timeZone) ?? departure;
  const start: WeatherSample = {
    coordinate: roundPoint(first),
    distanceMetres: 0,
    atLocal: startLocal,
  };
  const legs = legsOf(segments);
  const total = legs.reduce((sum, leg) => sum + leg.length, 0);
  const moving =
    typeof movingSeconds === 'number' && Number.isFinite(movingSeconds) && movingSeconds >= 0
      ? movingSeconds
      : null;
  if (!legs.length || total < MIN_GAP_METRES || moving === null) return [start];
  const count = Math.min(MAX_SAMPLES, Math.floor(total / MIN_GAP_METRES) + 1);
  const samples: WeatherSample[] = [];
  for (let index = 0; index < count; index++) {
    const distance = (total * index) / (count - 1);
    const atLocal = localClock(departure, moving * (distance / total), timeZone);
    if (!atLocal) continue;
    samples.push({
      coordinate: roundPoint(pointAt(legs, distance)),
      distanceMetres: distance,
      atLocal,
    });
  }
  return samples.length > 0 ? samples : [start];
}
