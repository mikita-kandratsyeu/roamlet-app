import { distanceBetween } from './stats';
import type { Coordinate, SurfaceBreakdown } from './types';

// OpenRouteService directions surface codes, including the legacy codes 5, 9 and 16.
export const routeSurfaceLabels = [
  'Unknown',
  'Paved',
  'Unpaved',
  'Asphalt',
  'Concrete',
  'Cobblestone',
  'Metal',
  'Wood',
  'Compacted gravel',
  'Fine gravel',
  'Gravel',
  'Dirt',
  'Ground',
  'Ice',
  'Paving stones',
  'Sand',
  'Woodchips',
  'Grass',
  'Grass pavers',
] as const;

function surfaceCode(code: number): boolean {
  return Number.isInteger(code) && code >= 0 && code < routeSurfaceLabels.length;
}

function field(value: unknown, key: string): unknown {
  return value && typeof value === 'object' && Object.hasOwn(value, key)
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

export function measureRouteSurface(
  coordinates: Coordinate[],
  extras: unknown,
  distance: number,
): SurfaceBreakdown | undefined {
  if (distance <= 0) return;
  const unknown = { 0: distance };
  const values = field(field(extras, 'surface'), 'values');
  if (!Array.isArray(values) || !values.length || values.length >= coordinates.length)
    return unknown;

  const distances: SurfaceBreakdown = { 0: 0 };
  const addEdges = (from: number, to: number, code: number) => {
    for (let i = from; i < to; i++) {
      const metres = distanceBetween(coordinates[i], coordinates[i + 1]);
      distances[code] = (distances[code] ?? 0) + metres;
    }
  };
  let previousEnd = 0;
  for (const range of values) {
    if (!Array.isArray(range) || range.length !== 3) return unknown;
    const [start, end, code]: unknown[] = range;
    if (
      typeof start !== 'number' ||
      typeof end !== 'number' ||
      typeof code !== 'number' ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      !Number.isSafeInteger(code) ||
      start < previousEnd ||
      end <= start ||
      end >= coordinates.length
    )
      return unknown;
    // ORS uses geometry vertex indices; adjacent ranges share a vertex, not an edge.
    addEdges(previousEnd, start, 0);
    addEdges(start, end, surfaceCode(code) ? code : 0);
    previousEnd = end;
  }
  addEdges(previousEnd, coordinates.length - 1, 0);
  return distances;
}

export function validRouteSurface(value: unknown, distance: number): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.hasOwn(value, '0'))
    return false;
  let total = 0;
  for (const [key, metres] of Object.entries(value)) {
    if (
      !surfaceCode(Number(key)) ||
      String(Number(key)) !== key ||
      typeof metres !== 'number' ||
      !Number.isFinite(metres) ||
      metres < 0
    )
      return false;
    total += metres;
  }
  return distance > 0 && Number.isFinite(total) && Math.abs(total - distance) <= distance * 1e-9;
}
