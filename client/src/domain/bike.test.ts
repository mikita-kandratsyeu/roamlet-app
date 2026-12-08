import { describe, expect, it } from 'vitest';
import {
  buildAiGarageBikes,
  cyclingProfileForBikeType,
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
    expect(cyclingProfileForBikeType('city')).toBe('cycling-regular');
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

  it('builds anonymous garage chat context from names and maintenance', () => {
    const context = buildAiGarageBikes([
      bike({
        name: 'Gravel rig',
        type: 'gravel',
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
        maintenanceCount: 2,
        recentMaintenance: [
          expect.objectContaining({ date: '2026-01-10', kind: 'chain' }),
          expect.objectContaining({ date: '2026-01-01', kind: 'brakes' }),
        ],
      }),
    ]);
  });
});