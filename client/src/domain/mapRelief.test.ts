import { expect, it } from 'vitest';
import {
  reliefAnchor,
  reliefDemSource,
  reliefSourceId,
  RELIEF_MAX_ZOOM,
  RELIEF_SOURCE_ID,
} from './mapRelief';

it('anchors hillshade under the first road or label and keeps terrain visual-only', () => {
  expect(
    reliefAnchor([
      { id: 'land', type: 'fill' },
      { id: 'road', type: 'line' },
      { id: 'label', type: 'symbol' },
    ]),
  ).toBe('road');
  expect(reliefAnchor([{ id: 'osm-standard', type: 'raster' }])).toBeUndefined();
  expect(reliefAnchor(undefined)).toBeUndefined();
  expect(reliefDemSource).toMatchObject({
    type: 'raster-dem',
    encoding: 'terrarium',
    tileSize: 512,
    maxzoom: RELIEF_MAX_ZOOM,
    tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
  });
  expect(reliefDemSource.attribution).toContain('https://mapterhorn.com/');
  expect(reliefDemSource).not.toHaveProperty('url');
  expect(reliefSourceId({ sourceId: RELIEF_SOURCE_ID })).toBe(RELIEF_SOURCE_ID);
  expect(reliefSourceId({ error: new Error('tiles') })).toBeUndefined();
  expect(reliefSourceId({ sourceId: 12 })).toBeUndefined();
  expect(reliefSourceId(undefined)).toBeUndefined();
});
