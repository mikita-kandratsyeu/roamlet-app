import { expect, it } from 'vitest';
import { ROUTE_WIDTH_REFERENCE_ZOOM, widthAtZoom, zoomScaledPixels } from './mapLineWidth';

it('keeps the previous route width at the planning zoom and tapers toward street level', () => {
  const line = zoomScaledPixels(4);
  expect(ROUTE_WIDTH_REFERENCE_ZOOM).toBe(11);
  expect(widthAtZoom(line, 6)).toBeCloseTo(5.5);
  expect(widthAtZoom(line, 11)).toBeCloseTo(4);
  expect(widthAtZoom(line, 16)).toBeCloseTo(2.5);
  expect(widthAtZoom(zoomScaledPixels(8), 11)).toBeCloseTo(8);
  expect(widthAtZoom(zoomScaledPixels(28, 28), 16)).toBe(28);
  expect(widthAtZoom(zoomScaledPixels(28, 28), 6)).toBeCloseTo(38.5);
  expect(widthAtZoom(zoomScaledPixels(28, 28), 11)).toBeGreaterThan(28);
});
