/** Visual hillshade only. Do not sample this source for route heights or profiles. */
export const RELIEF_SOURCE_ID = 'terrain-relief';
export const RELIEF_LAYER_ID = 'terrain-hillshade';

/** Global Mapterhorn coverage. Higher zooms are regional and would 404 elsewhere. */
export const RELIEF_MAX_ZOOM = 12;

export const reliefDemSource = {
  type: 'raster-dem' as const,
  tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
  encoding: 'terrarium' as const,
  tileSize: 512,
  maxzoom: RELIEF_MAX_ZOOM,
  attribution: '© <a href="https://mapterhorn.com/">Mapterhorn</a>',
};

export const reliefHillshadePaint = {
  'hillshade-exaggeration': 0.28,
  'hillshade-illumination-direction': 335,
  'hillshade-shadow-color': '#334155',
  'hillshade-highlight-color': '#fffbeb',
};

export function reliefAnchor(layers: { id: string; type: string }[] | undefined) {
  return layers?.find((layer) => layer.type === 'line' || layer.type === 'symbol')?.id;
}

/** Tile failures bubble to the map with the source id added by MapLibre. */
export function reliefSourceId(event: object | undefined) {
  if (!event || !('sourceId' in event)) return undefined;
  return typeof event.sourceId === 'string' ? event.sourceId : undefined;
}
