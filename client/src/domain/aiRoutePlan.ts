import type { Coordinate, Waypoint } from './types';

export function resolveAiRoutePlan(
  plan: readonly string[],
  waypoints: readonly Waypoint[],
  coordinates: readonly Coordinate[],
): Waypoint[] | null {
  const next = plan.map((ref, index) => {
    const position = Number(ref.slice(1)) - 1;
    if (ref.startsWith('P')) {
      const point = waypoints[position];
      if (!point) return null;
      if (plan[index + 1] === `P${position + 2}`) return point;
      const updated = { ...point };
      delete updated.legMode;
      return updated;
    }
    const coordinate = coordinates[position];
    return coordinate
      ? {
          id: crypto.randomUUID(),
          name: `${coordinate[1].toFixed(5)}, ${coordinate[0].toFixed(5)}`,
          coordinate,
        }
      : null;
  });
  if (!next.every((point) => point !== null)) return null;
  if (
    next.every((point, index) => point.id === waypoints[index]?.id) &&
    next.length === waypoints.length
  )
    return null;
  return next;
}
