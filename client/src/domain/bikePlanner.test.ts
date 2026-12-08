import { describe, expect, it } from 'vitest';
import { bikeEditorPatch, newBike } from './bike';
import { DEFAULT_ROUTING_OPTIONS } from './routingOptions';

describe('bike planner patch', () => {
  it('updates cycling speed and profile without changing hiking speed', () => {
    const bike = newBike({ name: 'Gravel', type: 'gravel', speedKmh: 23 });
    const patch = bikeEditorPatch(bike, { cycling: 18, hiking: 5 }, DEFAULT_ROUTING_OPTIONS);
    expect(patch.speeds).toEqual({ cycling: 23, hiking: 5 });
    expect(patch.routingOptions.cyclingProfile).toBe('cycling-gravel');
    expect(patch.selectedBikeId).toBe(bike.id);
  });
});