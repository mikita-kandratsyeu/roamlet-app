import { expect, it } from 'vitest';
import { latestScenarioDeparture } from './timeScenario';

const range = { lowerSeconds: 1800, upperSeconds: 3601 };

it('uses the upper bound and never rounds the start later than the deadline allows', () => {
  expect(latestScenarioDeparture('2026-01-01T00:30', range, 'UTC')).toEqual({
    local: '2025-12-31T23:29',
    offsetMinutes: 0,
  });
});

it('subtracts elapsed time across DST and preserves the offset in a repeated departure hour', () => {
  expect(latestScenarioDeparture('2026-03-29T03:30', range, 'Europe/Berlin')).toEqual({
    local: '2026-03-29T01:29',
    offsetMinutes: 60,
  });
  expect(latestScenarioDeparture('2026-10-25T03:30', range, 'Europe/Berlin')).toEqual({
    local: '2026-10-25T02:29',
    offsetMinutes: 60,
  });
  expect(latestScenarioDeparture('2026-03-29T02:30', range, 'Europe/Berlin')).toBe('missing');
  expect(latestScenarioDeparture('2026-10-25T02:30', range, 'Europe/Berlin')).toBe('ambiguous');
});

it('rejects invalid deadlines, unavailable ranges and departures outside the calendar', () => {
  expect(latestScenarioDeparture('2026-02-30T10:00', range, 'UTC')).toBeNull();
  expect(latestScenarioDeparture('0001-01-01T01:30', range, 'UTC')).toMatchObject({
    local: '0001-01-01T00:29',
  });
  expect(latestScenarioDeparture('0001-01-01T00:30', range, 'UTC')).toBeNull();
  expect(latestScenarioDeparture('2026-01-01T00:30', null, 'UTC')).toBeNull();
  expect(
    latestScenarioDeparture('2026-01-01T00:30', { ...range, upperSeconds: 1700 }, 'UTC'),
  ).toBeNull();
  expect(latestScenarioDeparture('2026-01-01T00:30', range, undefined)).toBeNull();
});
