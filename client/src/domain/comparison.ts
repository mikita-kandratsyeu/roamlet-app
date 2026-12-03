import type { PlannedRoute } from './types';

export const MIN_COMPARISON_ROUTES = 2;
export const MAX_COMPARISON_ROUTES = 5;

export function isValidComparisonSelection(routes: readonly Pick<PlannedRoute, 'id'>[]): boolean {
  return (
    routes.length >= MIN_COMPARISON_ROUTES &&
    routes.length <= MAX_COMPARISON_ROUTES &&
    new Set(routes.map((route) => route.id)).size === routes.length
  );
}

export function hasComparisonElevation(route: PlannedRoute): boolean {
  if (route.source !== 'gpx' && route.elevationSource !== 'openrouteservice') return false;
  const points = route.segments.flat();
  return points.length > 1 && points.every((point) => Number.isFinite(point[2]));
}

export type AiComparisonRoute = {
  activity: PlannedRoute['activity'];
  distanceMetres?: number;
  durationSeconds?: number;
  ascentMetres?: number;
  descentMetres?: number;
};

export function buildAiComparisonRoutes(routes: readonly PlannedRoute[]): AiComparisonRoute[] {
  function metric(value: number | undefined, minimum = 0) {
    return value !== undefined && Number.isFinite(value) && value >= minimum && value <= 100_000_000
      ? Math.round(value)
      : undefined;
  }
  return routes.map((route) => {
    const elevation = hasComparisonElevation(route);
    return {
      activity: route.activity,
      distanceMetres: metric(route.stats.distance),
      durationSeconds: metric(route.stats.duration, 1),
      ascentMetres: elevation ? metric(route.stats.ascent) : undefined,
      descentMetres: elevation ? metric(route.stats.descent) : undefined,
    };
  });
}
