import { expect, it } from 'vitest';
import { buildAiRouteContext, buildAiRouteSummary } from './aiReview';
import { calculateStats } from './stats';
import type { Coordinate, PlannedRoute, Waypoint } from './types';

function route(segments: Coordinate[][]): PlannedRoute {
  return {
    id: 'private-route-id',
    name: 'Private trail',
    description: 'Not to be sent',
    activity: 'hiking',
    departureLocal: '2026-12-02T08:30',
    source: 'gpx',
    segments,
    waypoints: [],
    stats: calculateStats(segments, 'hiking'),
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01',
  };
}

it('uses anonymous measured stages and climbs, and adds explicit pauses to the range only once', () => {
  const points: Coordinate[] = [
    [11, 47, 100],
    [11.01, 47, 101],
    [11.03, 47, 161],
  ];
  const waypoints: Waypoint[] = points.map((coordinate, index) => ({
    coordinate,
    id: `private-id-${index}`,
    name: `Private point ${index}`,
    ...(index > 0 && { pauseMinutes: index * 5 }),
  }));
  const summary = buildAiRouteSummary(
    route([points]),
    waypoints,
    {
      moving: 1800,
      movingRange: { lower: 1500.2, upper: 2400.1 },
    },
    45,
  );
  expect(summary.pauseSeconds).toBe(900);
  expect(summary.details).toEqual({
    geometry: 'continuous',
    totalRange: { lowerSeconds: 2400, upperSeconds: 3301 },
    waypointPauses: { count: 2, longestSeconds: 600 },
    stages: { count: 2, longest: { number: 2, distanceMetres: expect.any(Number) } },
    climbs: {
      count: 1,
      largest: { startMetres: 0, lengthMetres: expect.any(Number), gainMetres: 61 },
    },
  });
  expect(JSON.stringify(summary)).not.toMatch(/private|departure|coordinates|2026|Not to be sent/i);
});

it('does not infer a total duration, comparable stages, or missing ascent through a GPX gap', () => {
  const summary = buildAiRouteSummary(
    route([
      [
        [11, 47],
        [11.01, 47],
      ],
      [
        [12, 47],
        [12.02, 47],
      ],
    ]),
    [],
    { moving: 1800, movingRange: { lower: 1500, upper: 2400 } },
    10,
  );
  expect(summary.details).toEqual({ geometry: 'gaps' });
  expect(summary.pauseSeconds).toBe(600);
  expect(summary).not.toHaveProperty('ascentMetres');
});

it('locates the longest stage of a closed route using its matched finish, not its identical start', () => {
  const points: Coordinate[] = [
    [11, 47],
    [11.01, 47],
    [11.02, 47.01],
    [11, 47],
  ];
  const waypoints: Waypoint[] = [points[0], points[1], points[3]].map((coordinate, index) => ({
    id: `stop-${index}`,
    name: `Stop ${index}`,
    coordinate,
  }));
  const { summary, longestStageSegments } = buildAiRouteContext(
    route([points]),
    waypoints,
    null,
    0,
  );
  expect(summary.details.stages?.longest.number).toBe(2);
  const stage = longestStageSegments?.[0];
  expect(stage?.[0][0]).toBeCloseTo(11.01, 8);
  expect(stage).toContainEqual(points[2]);
  expect(stage?.at(-1)?.[0]).toBeCloseTo(11, 8);
});
