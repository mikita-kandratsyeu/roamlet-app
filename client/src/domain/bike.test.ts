import { describe, expect, it } from 'vitest';
import {
  BIKE_TYPES,
  buildAiGarageBikes,
  bikeForNewRoute,
  bikeMatchesQuery,
  withBikeDefaults,
  cyclingProfileForBikeType,
  cyclingProfileLabelKey,
  newestMaintenanceId,
  newBike,
  validateBike,
  type Bike,
} from './bike';

const bike = (patch: Partial<Bike> = {}): Bike => ({
  ...newBike({ name: 'Roadster', type: 'road', speedKmh: 26 }),
  ...patch,
});

describe('bike model', () => {
  it('maps bike types to cycling profiles', () => {
    expect(cyclingProfileForBikeType('road')).toBe('cycling-road');
    expect(cyclingProfileForBikeType('gravel')).toBe('cycling-gravel');
    expect(cyclingProfileForBikeType('mountain')).toBe('cycling-mountain');
    expect(cyclingProfileForBikeType('regular')).toBe('cycling-regular');
    expect(cyclingProfileLabelKey('cycling-road')).toBe('Road cycling');
  });

  it('rejects invalid maintenance dates and duplicate maintenance ids', () => {
    expect(() =>
      validateBike({
        ...bike(),
        maintenance: [
          {
            id: 'a',
            date: '2026-02-30',
            kind: 'chain',
            note: '',
          },
        ],
      }),
    ).toThrow();
    expect(() =>
      validateBike({
        ...bike(),
        maintenance: [
          { id: 'a', date: '2026-01-01', kind: 'chain', note: '' },
          { id: 'a', date: '2026-01-02', kind: 'tires', note: '' },
        ],
      }),
    ).toThrow();
  });

  it('defaults missing favorite flags and validates search matching', () => {
    const item = newBike({ name: 'Weekend gravel', type: 'gravel' });
    expect(item.favorite).toBe(false);
    expect(bikeMatchesQuery({ ...item, note: 'Fast rollers' }, 'gravel', 'Gravel bike')).toBe(true);
    expect(bikeMatchesQuery(item, 'mountain', 'Gravel bike')).toBe(false);
    expect(() => validateBike({ ...item, favorite: 'yes' as unknown as boolean })).toThrow();
  });

  it('picks the newest maintenance entry and the default bike for a new route', () => {
    const older = { id: 'old', date: '2026-01-01', kind: 'chain' as const, note: '' };
    const newer = { id: 'new', date: '2026-03-01', kind: 'brakes' as const, note: '' };
    const sameDay = { id: 'later', date: '2026-03-01', kind: 'tires' as const, note: '' };
    expect(newestMaintenanceId([older, newer, sameDay])).toBe('later');
    expect(newestMaintenanceId([])).toBeNull();
    const road = bike({ name: 'Roadster' });
    const gravel = bike({ name: 'Gravel' });
    expect(bikeForNewRoute([road, gravel], gravel.id)).toBe(gravel);
    expect(bikeForNewRoute([road], 'missing')).toBeNull();
    expect(bikeForNewRoute([road], null)).toBeNull();
    expect(withBikeDefaults({ ...road, type: 'city' as Bike['type'] }).type).toBe('regular');
    expect(withBikeDefaults({ ...road, type: 'ebike' as Bike['type'] }).type).toBe('regular');
    expect(BIKE_TYPES).toEqual(['regular', 'road', 'mountain', 'gravel']);
  });

  it('builds anonymous garage chat context from names and maintenance', () => {
    const context = buildAiGarageBikes([
      bike({
        name: 'Gravel rig',
        type: 'gravel',
        note: '  38 mm tires  ',
        maintenance: [
          { id: '1', date: '2026-01-10', kind: 'chain', note: 'Waxed' },
          { id: '2', date: '2026-01-01', kind: 'brakes', note: 'Pads' },
        ],
      }),
    ]);
    expect(context).toEqual([
      expect.objectContaining({
        name: 'Gravel rig',
        type: 'gravel',
        note: '38 mm tires',
        maintenanceCount: 2,
        recentMaintenance: [
          expect.objectContaining({ date: '2026-01-10', kind: 'chain' }),
          expect.objectContaining({ date: '2026-01-01', kind: 'brakes' }),
        ],
      }),
    ]);
  });
});
