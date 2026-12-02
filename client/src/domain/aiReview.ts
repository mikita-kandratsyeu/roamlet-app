import { analyzeClimbs } from './climbs';
import { prepareRouteSchedule, validPauseMinutes, WAYPOINT_MATCH_METRES } from './schedule';
import type { estimatePersonalTime } from './time';
import type { Activity, PlannedRoute, Waypoint } from './types';

export type AiReviewTiming = Pick<
  NonNullable<ReturnType<typeof estimatePersonalTime>>,
  'moving' | 'movingRange'
>;

export type AiRouteSummary = {
  activity: Activity;
  distanceMetres: number;
  movingSeconds: number;
  pauseSeconds: number;
  ascentMetres?: number;
  details: {
    geometry: 'continuous' | 'gaps' | 'unknown';
    totalRange?: { lowerSeconds: number; upperSeconds: number };
    waypointPauses?: { count: number; longestSeconds: number };
    stages?: { count: number; longest: { number: number; distanceMetres: number } };
    climbs?: {
      count: number;
      largest?: { startMetres: number; lengthMetres: number; gainMetres: number };
    };
  };
};

export const aiReviewSections = ['pace', 'breaks', 'buffer', 'limitations'] as const;
export type AiReviewResult = Record<(typeof aiReviewSections)[number], string>;

export function buildAiRouteSummary(
  ...args: Parameters<typeof buildAiRouteContext>
): AiRouteSummary {
  return buildAiRouteContext(...args).summary;
}

export function buildAiRouteContext(
  route: PlannedRoute,
  waypoints: readonly Waypoint[],
  timing: AiReviewTiming | null,
  stopsMinutes: number,
) {
  const explicitPauses = waypoints.flatMap(({ pauseMinutes }) =>
    validPauseMinutes(pauseMinutes) ? [pauseMinutes] : [],
  );
  const pauseSeconds = Math.round(
    (explicitPauses.length
      ? explicitPauses.reduce((total, pause) => total + pause, 0)
      : stopsMinutes) * 60,
  );
  const details: AiRouteSummary['details'] = { geometry: 'unknown' };
  if (explicitPauses.length) {
    details.waypointPauses = {
      count: explicitPauses.filter((pause) => pause > 0).length,
      longestSeconds: Math.max(...explicitPauses) * 60,
    };
  }

  const pointCount = route.segments.reduce((count, segment) => count + segment.length, 0);
  const matchWaypoints =
    waypoints.length >= 2 && waypoints.length <= 50 && pointCount * waypoints.length <= 250_000;
  const geometry = prepareRouteSchedule(
    route.segments,
    matchWaypoints ? waypoints.map(({ coordinate }) => coordinate) : [],
  );
  if (geometry) {
    details.geometry = geometry.endChain === 0 ? 'continuous' : 'gaps';
    if (details.geometry === 'continuous' && timing) {
      details.totalRange = {
        lowerSeconds: Math.floor(timing.movingRange.lower) + pauseSeconds,
        upperSeconds: Math.ceil(timing.movingRange.upper) + pauseSeconds,
      };
    }
    if (details.geometry === 'continuous' && matchWaypoints) {
      const offsets = geometry.matches.map((point) =>
        point === null ? null : Math.round(point.along),
      );
      const first = offsets[0];
      const last = offsets.at(-1);
      if (
        typeof first === 'number' &&
        typeof last === 'number' &&
        first <= WAYPOINT_MATCH_METRES &&
        geometry.total - last <= WAYPOINT_MATCH_METRES
      ) {
        let longest = { number: 0, distanceMetres: 0 };
        const valid = offsets.slice(1).every((to, index) => {
          const from = offsets[index];
          if (from === null || to === null || to <= from) return false;
          const distanceMetres = to - from;
          if (distanceMetres > longest.distanceMetres)
            longest = { number: index + 1, distanceMetres };
          return true;
        });
        if (valid) details.stages = { count: offsets.length - 1, longest };
      }
    }
  }

  const climbAnalysis = analyzeClimbs(route);
  const largestClimb = climbAnalysis.climbs.reduce<(typeof climbAnalysis.climbs)[number] | null>(
    (best, climb) => (!best || climb.ascentMeters > best.ascentMeters ? climb : best),
    null,
  );
  // A zero count is meaningful only when heights cover the whole route.
  if (
    climbAnalysis.available &&
    (climbAnalysis.climbs.length || route.stats.ascent !== undefined)
  ) {
    details.climbs = {
      count: climbAnalysis.climbs.length,
      ...(largestClimb && {
        largest: {
          startMetres: Math.round(largestClimb.startDistanceMeters),
          lengthMetres: Math.round(largestClimb.lengthMeters),
          gainMetres: Math.round(largestClimb.ascentMeters),
        },
      }),
    };
  }

  const summary: AiRouteSummary = {
    activity: route.activity,
    distanceMetres: Math.round(route.stats.distance),
    movingSeconds: Math.round(timing?.moving ?? route.stats.duration),
    pauseSeconds,
    ...(route.stats.ascent === undefined ? {} : { ascentMetres: Math.round(route.stats.ascent) }),
    details,
  };
  return {
    summary,
    largestClimb,
    longestStageSegments: details.stages
      ? geometry?.legSegments(details.stages.longest.number - 1)
      : undefined,
  };
}
