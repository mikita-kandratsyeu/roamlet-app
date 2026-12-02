import type { Coordinate, Waypoint } from './types';
import type { ChatPlaceQuery } from '../../../shared/ai-chat.mjs';

export type LocatedStop = { label: string; coordinate: [number, number] };
export type NamedRoutePlan = { ids: string[]; places: ChatPlaceQuery[]; coordinates: Coordinate[] };

export function resolveAiRoutePlan(
  plan: readonly string[],
  waypoints: readonly Waypoint[],
  coordinates: readonly Coordinate[],
  places: readonly LocatedStop[] = [],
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
    const place = ref.startsWith('L') ? places[position] : undefined;
    const coordinate =
      place?.coordinate ?? (ref.startsWith('C') ? coordinates[position] : undefined);
    return coordinate
      ? {
          id: crypto.randomUUID(),
          name: place?.label ?? `${coordinate[1].toFixed(5)}, ${coordinate[0].toFixed(5)}`,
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
