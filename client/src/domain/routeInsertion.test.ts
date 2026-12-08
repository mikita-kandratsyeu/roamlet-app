import { expect, it } from 'vitest';
import { mergeWaypointsAlongTrack, routeInsertion, routeSectionSegments } from './routeInsertion';
import type { Coordinate, Waypoint } from './types';
const points = (...coordinates: Coordinate[]): Waypoint[] =>
  coordinates.map((coordinate, index) => ({ id: String(index), name: String(index), coordinate }));
it('extracts selected section bends without including other legs or mutating geometry', () => {
  const geometry: Coordinate[][] = [[[0, 0], [0, 2], [1, 2], [1, 0], [9, 0]]];
  const original = structuredClone(geometry);
  const stops = points([0, 0], [1, 0], [9, 0]);
  expect(routeSectionSegments(geometry, stops, 0)).toEqual([[[0, 0], [0, 2], [1, 2], [1, 0]]]);
  const second = routeSectionSegments(geometry, stops, 1).flat();
  expect(second[0]).toEqual([1, 0]);
  expect(second.at(-1)).toEqual([9, 0]);
  expect(second).not.toContainEqual([0, 2]);
  expect(geometry).toEqual(original);
});
it('clips stop positions within edges and preserves gaps in section geometry', () => {
  expect(routeSectionSegments([[[0, 0, 100], [1, 0, 200]]], points([0.2, 0], [0.8, 0]), 0))
    .toEqual([[[0.2, 0, 120], [0.8, 0, 180]]]);
  expect(routeSectionSegments([[[0, 0], [1, 0]], [[2, 0], [3, 0]]], points([0, 0], [3, 0]), 0))
    .toEqual([[[0, 0], [1, 0]], [[2, 0], [3, 0]]]);
});
it('returns no fit geometry for missing or invalid sections', () => {
  expect(routeSectionSegments([], points([0, 0], [1, 0]), 0)).toEqual([]);
  expect(routeSectionSegments([[[0, 0], [1, 0]]], points([0, 0], [1, 0]), 1)).toEqual([]);
  expect(routeSectionSegments([[[0, 0], [0, 0]]], points([0, 0], [0, 0]), 0)).toEqual([]);
});
it('inserts between route-ordered stops rather than the nearest pin on a hairpin', () => {
  const geometry: Coordinate[][] = [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0.1],
    ],
  ];
  const result = routeInsertion([0, 0.5], geometry, points([0, 0], [1, 1], [0, 0.1]));
  expect(result?.index).toBe(2);
  expect(result?.coordinate[0]).toBeCloseTo(0);
  expect(result?.coordinate[1]).toBeCloseTo(0.5);
});
it('projects onto the line and interpolates elevation without modifying the snapshot', () => {
  const geometry: Coordinate[][] = [
    [
      [10, 40, 100],
      [12, 42, 200],
    ],
  ];
  const snapshot = structuredClone(geometry);
  const result = routeInsertion([11, 41], geometry, points([10, 40], [12, 42]));
  expect(result).toEqual({ index: 1, coordinate: [11, 41, 150] });
  expect(geometry).toEqual(snapshot);
});
it('inserts standalone waypoints along the track and keeps its start and finish', () => {
  const track = points([0, 0], [1, 0], [2, 0]);
  const waypoints: Waypoint[] = [
    { id: 'finish-stop', name: 'Finish stop', coordinate: [2, -1] },
    { id: 'middle-stop', name: 'Middle stop', coordinate: [1.5, 0.1] },
    { id: 'start-stop', name: 'Start stop', coordinate: [0, 1] },
  ];
  const ordered = mergeWaypointsAlongTrack(track, waypoints);
  expect(ordered.map(({ id }) => id)).toEqual([
    '0',
    'start-stop',
    '1',
    'middle-stop',
    'finish-stop',
    '2',
  ]);
  expect(ordered[1].coordinate).toEqual([0, 1]);
  expect(ordered[4].coordinate).toEqual([2, -1]);
});
it('uses a consistent route distance scale across changing latitudes', () => {
  const geometry: Coordinate[][] = [
    [
      [1, 10],
      [1, 60],
      [5, 60],
      [5, 70],
    ],
  ];
  expect(routeInsertion([3, 60], geometry, points([1, 10], [1, 60], [5, 70]))?.index).toBe(2);
});
it('does not create an insertion across segment gaps or beyond route endpoints', () => {
  const geometry: Coordinate[][] = [
    [
      [0, 0],
      [1, 0],
    ],
    [
      [2, 0],
      [3, 0],
    ],
  ];
  expect(routeInsertion([1.5, 0], geometry, points([0, 0], [3, 0]))).toBeNull();
  expect(routeInsertion([0.5, 0], geometry, points([0, 0], [3, 0]))).toBeNull();
  expect(routeInsertion([0.5, 0], geometry, points([0, 0], [1, 0], [2, 0], [3, 0]))).toEqual({
    index: 1,
    coordinate: [0.5, 0],
  });
  expect(routeInsertion([-1, 0], geometry, points([0, 0], [1, 0]))).toBeNull();
});
it('handles degenerate geometry and insufficient waypoints safely', () => {
  expect(routeInsertion([0, 0], [], points([0, 0], [1, 1]))).toBeNull();
  expect(routeInsertion([0, 0], [[[0, 0]]], points([0, 0], [1, 1]))).toBeNull();
  expect(
    routeInsertion(
      [0, 0],
      [
        [
          [0, 0],
          [0, 0],
        ],
      ],
      points([0, 0], [0, 0]),
    ),
  ).toBeNull();
  expect(
    routeInsertion(
      [0, 0],
      [
        [
          [0, 0],
          [1, 1],
        ],
      ],
      points([0, 0]),
    ),
  ).toBeNull();
});
it('matches the closing stop after intervening waypoints in a closed route', () => {
  const geometry: Coordinate[][] = [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ],
  ];
  expect(routeInsertion([0.5, 0.5], geometry, points([0, 0], [1, 1], [0, 0]))?.index).toBe(2);
});
