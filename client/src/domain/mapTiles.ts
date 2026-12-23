import type { StyleSpecification } from 'maplibre-gl';

export const DEFAULT_MAP_STYLE = '/osm-standard.json';
export const BRIGHT_MAP_STYLE = 'https://tiles.openfreemap.org/styles/bright';
export const CYCLE_MAP_STYLE = 'thunderforest-cycle';
export const MAP_STYLE_CONFIGURATION_MESSAGE =
  'Set VITE_MAP_STYLE to an HTTP(S) or root-relative style URL. Saved routes and GPX remain available. Offline basemaps are not supported.';
export const CYCLE_MAP_CONFIGURATION_MESSAGE =
  'Set a valid VITE_THUNDERFOREST_API_KEY to use OpenCycleMap. The key is public in browser requests.';

interface MapEnvironment {
  VITE_MAP_STYLE?: string;
  VITE_THUNDERFOREST_API_KEY?: string;
}

export function hasThunderforestApiKey(environment: MapEnvironment): boolean {
  return /^[a-z\d]{32}$/i.test(environment.VITE_THUNDERFOREST_API_KEY?.trim() ?? '');
}

export function mapTiles(
  environment: MapEnvironment,
  selection = environment.VITE_MAP_STYLE?.trim() || DEFAULT_MAP_STYLE,
): { style: string | StyleSpecification } {
  if (selection === CYCLE_MAP_STYLE) {
    if (!hasThunderforestApiKey(environment)) throw new Error(CYCLE_MAP_CONFIGURATION_MESSAGE);
    const apiKey = environment.VITE_THUNDERFOREST_API_KEY?.trim();
    if (!apiKey) throw new Error(CYCLE_MAP_CONFIGURATION_MESSAGE);
    return {
      style: {
        version: 8,
        sources: {
          thunderforest: {
            type: 'raster',
            tiles: [
              `https://api.thunderforest.com/cycle/{z}/{x}/{y}.png?apikey=${encodeURIComponent(apiKey)}`,
            ],
            tileSize: 256,
            minzoom: 0,
            maxzoom: 22,
            attribution:
              '<a href="https://www.thunderforest.com/">Maps © Thunderforest</a>, <a href="https://www.openstreetmap.org/copyright">Data © OpenStreetMap contributors</a>',
          },
        },
        layers: [{ id: 'thunderforest-cycle', type: 'raster', source: 'thunderforest' }],
      },
    };
  }

  const style = selection;
  let url: URL;
  try {
    url = new URL(style, 'https://roamlet.invalid');
  } catch {
    throw new Error(MAP_STYLE_CONFIGURATION_MESSAGE);
  }
  if (
    !(/^https?:\/\//i.test(style) || (style.startsWith('/') && !style.startsWith('//'))) ||
    !['http:', 'https:'].includes(url.protocol) ||
    style.includes('\\') ||
    url.username ||
    url.password
  ) {
    throw new Error(MAP_STYLE_CONFIGURATION_MESSAGE);
  }
  return { style };
}

/** Export previews use the planner’s Light map (the second style option). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function exportBasemapStyle(_environment: MapEnvironment = {}) {
  return BRIGHT_MAP_STYLE;
}
