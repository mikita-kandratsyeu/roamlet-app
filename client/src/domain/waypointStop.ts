import type { StopKind, Waypoint } from './types';

export const stopLabels: Record<StopKind, string> = {
  water: 'Water stop',
  food: 'Food stop',
  rest: 'Rest stop',
};

export function isStopKind(value: unknown): value is StopKind {
  return value === 'water' || value === 'food' || value === 'rest';
}

export function withoutStopDetails({ pauseMinutes, stopKind, ...point }: Waypoint) {
  void pauseMinutes;
  void stopKind;
  return point;
}

export function withStopDetails(point: Waypoint, { pauseMinutes, stopKind }: Waypoint): Waypoint {
  return {
    ...withoutStopDetails(point),
    ...(pauseMinutes === undefined ? {} : { pauseMinutes }),
    ...(stopKind === undefined ? {} : { stopKind }),
  };
}
