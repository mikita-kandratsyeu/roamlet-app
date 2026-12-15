/** Screen pixels at zoom 11, the previous constant width. */
const REFERENCE_ZOOM_SPAN = 10;
const OVERVIEW_ZOOM = 6;
const STREET_ZOOM = 16;
const OVERVIEW_SCALE = 1.375;
const STREET_SCALE = 0.625;

type ZoomWidth = ['interpolate', ['linear'], ['zoom'], number, number, number, number];

/**
 * Thicker on an overview and thinner at street level.
 * Zoom 11 keeps `referencePx`, so typical planning views stay at the previous size.
 * `minimum` keeps an editing target from shrinking below a usable width.
 */
export function zoomScaledPixels(referencePx: number, minimum = 0): ZoomWidth {
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    OVERVIEW_ZOOM,
    referencePx * OVERVIEW_SCALE,
    STREET_ZOOM,
    Math.max(minimum, referencePx * STREET_SCALE),
  ];
}

export function widthAtZoom(expression: ZoomWidth, zoom: number) {
  const startZoom = expression[3];
  const startWidth = expression[4];
  const endZoom = expression[5];
  const endWidth = expression[6];
  const progress = (zoom - startZoom) / (endZoom - startZoom);
  return startWidth + (endWidth - startWidth) * progress;
}

export const ROUTE_WIDTH_REFERENCE_ZOOM = OVERVIEW_ZOOM + REFERENCE_ZOOM_SPAN / 2;
