import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Toaster } from './ui/sonner';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MAP_VIEW_KEY, defaultMapView } from '../domain/mapView';
import { toast } from 'sonner';
import {
  PREFERENCES_KEY,
  loadPreferences,
  savePreferences,
  resetPreferences,
} from '../domain/preferences';
import { BRIGHT_MAP_STYLE } from '../domain/mapTiles';
import { zoomScaledPixels } from '../domain/mapLineWidth';
import { RELIEF_LAYER_ID, RELIEF_SOURCE_ID, reliefDemSource } from '../domain/mapRelief';
import { RouteMap } from './RouteMap';
import i18n from '../i18n';
import type { Coordinate } from '../domain/types';
import type { Look } from '../theme';
const mocks = vi.hoisted(() => ({
  options: vi.fn(),
  canvas: null as HTMLCanvasElement | null,
  handlers: new Map<
    string,
    (event?: {
      lngLat?: { lng: number; lat: number };
      point?: { x: number; y: number };
      originalEvent?: MouseEvent | TouchEvent;
      type?: string;
      sourceId?: string;
    }) => void
  >(),
  query: vi.fn<() => unknown[]>(() => []),
  layer: vi.fn(),
  sourceInstalled: false,
  accuracyInstalled: false,
  source: vi.fn(),
  accuracyData: vi.fn(),
  jump: vi.fn(),
  markerOptions: vi.fn(),
  markerPosition: vi.fn(),
  zoom: 10,
  markerDrag: [] as (() => void)[],
  markerHandlers: [] as Map<string, () => void>[],
  markerRemove: vi.fn(),
  data: vi.fn(),
  control: vi.fn(),
  attribution: vi.fn(),
  fit: vi.fn(),
  boundsExtend: vi.fn(),
  remove: vi.fn(),
  paint: vi.fn(),
  zoomIn: vi.fn(),
  zoomOut: vi.fn(),
  fly: vi.fn(),
  setStyle: vi.fn(),
  extraData: new Map<string, ReturnType<typeof vi.fn>>(),
  bearing: 20,
  ease: vi.fn(),
  scale: vi.fn(),
  reliefInstalled: false,
  styleLayers: [] as { id: string; type: string }[],
  removedLayers: [] as string[],
  removedSources: [] as string[],
  theme: 'light',
  look: 'default' as Look,
}));
vi.mock('../theme', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../theme')>()),
  useTheme: () => ({ resolvedTheme: mocks.theme, look: mocks.look }),
}));
vi.mock('maplibre-gl', () => ({
  Map: class {
    constructor(options: unknown) {
      mocks.options(options);
      mocks.canvas = this.canvas;
    }
    on(event: string, handler: () => void) {
      mocks.handlers.set(event, handler);
    }
    addControl = mocks.control;
    canvas = document.createElement('canvas');
    getCanvas() {
      return this.canvas;
    }
    addSource(id: string, options: unknown) {
      mocks.source(id, options);
      if (id === 'location-accuracy') mocks.accuracyInstalled = true;
      else if (id === 'route') mocks.sourceInstalled = true;
      else mocks.extraData.set(id, vi.fn());
    }
    addLayer(layer: { id?: string }, before?: string) {
      if (before === undefined) mocks.layer(layer);
      else mocks.layer(layer, before);
      if (layer?.id === RELIEF_LAYER_ID) mocks.reliefInstalled = true;
    }
    getLayer(id: string) {
      if (id === RELIEF_LAYER_ID) return mocks.reliefInstalled ? {} : undefined;
      return id === 'route-hit' && mocks.sourceInstalled ? {} : undefined;
    }
    getStyle() {
      return { layers: mocks.styleLayers };
    }
    removeLayer(id: string) {
      if (id === RELIEF_LAYER_ID) mocks.reliefInstalled = false;
      mocks.removedLayers.push(id);
    }
    removeSource(id: string) {
      mocks.extraData.delete(id);
      mocks.removedSources.push(id);
    }
    unproject([x, y]: number[]) {
      return { lng: x / 1000, lat: y / 1000 };
    }
    dragPan = { isEnabled: () => true, disable: vi.fn(), enable: vi.fn() };
    queryRenderedFeatures = mocks.query;
    jumpTo = mocks.jump;
    resize() {}
    getSource(id: string) {
      if (id === 'location-accuracy')
        return mocks.accuracyInstalled ? { setData: mocks.accuracyData } : undefined;
      if (id === 'route') return mocks.sourceInstalled ? { setData: mocks.data } : undefined;
      const setData = mocks.extraData.get(id);
      return setData ? { setData } : undefined;
    }
    getCenter() {
      return { wrap: () => ({ lng: 12, lat: 48 }) };
    }
    getZoom() {
      return mocks.zoom;
    }
    getBearing() {
      return mocks.bearing;
    }
    easeTo = mocks.ease;
    getPitch() {
      return 30;
    }
    fitBounds = mocks.fit;
    flyTo = mocks.fly;
    remove = mocks.remove;
    setPaintProperty = mocks.paint;
    zoomIn = mocks.zoomIn;
    zoomOut = mocks.zoomOut;
    setStyle = mocks.setStyle;
  },
  Marker: class {
    handlers = new Map<string, () => void>();
    constructor(options: unknown) {
      mocks.markerOptions(options);
      mocks.markerHandlers.push(this.handlers);
    }
    setLngLat(coordinate: unknown) {
      mocks.markerPosition(coordinate);
      return this;
    }
    addTo() {
      return this;
    }
    on(event: string, handler: () => void) {
      this.handlers.set(event, handler);
      if (event === 'dragend') mocks.markerDrag.push(handler);
    }
    getLngLat() {
      return { lng: 13, lat: 49 };
    }
    remove = mocks.markerRemove;
  },
  ScaleControl: class {
    constructor(options: unknown) {
      mocks.scale(options);
    }
  },
  AttributionControl: class {
    constructor(options: unknown) {
      mocks.attribution(options);
    }
  },
  LngLatBounds: class {
    extend(coordinate: unknown) {
      mocks.boundsExtend(coordinate);
      return this;
    }
  },
}));
const props = {
  segments: [],
  waypoints: [],
  editable: true,
  fitToken: 0,
  onAdd: vi.fn(),
  onMove: vi.fn(),
  onError: vi.fn(),
};
const mockStorage = () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
  });
};
beforeEach(() => {
  mockStorage();
  render(<Toaster />);
  vi.stubEnv('VITE_ORS_API_KEY', 'test-only-not-a-real-ors-key');
  vi.stubEnv('VITE_MAP_STYLE', '');
  vi.clearAllMocks();
  mocks.theme = 'light';
  mocks.query.mockReturnValue([]);
  mocks.sourceInstalled = false;
  mocks.accuracyInstalled = false;
  mocks.zoom = 10;
  mocks.bearing = 20;
  mocks.extraData.clear();
  mocks.reliefInstalled = false;
  mocks.styleLayers = [];
  mocks.removedLayers = [];
  mocks.removedSources = [];
  mocks.handlers.clear();
  mocks.markerDrag.length = 0;
  mocks.markerHandlers.length = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it('shows an offline empty state without loading a map, with working local recovery actions', () => {
  const onLibrary = vi.fn();
  const onCheckConnection = vi.fn();
  render(
    <RouteMap
      {...props}
      online={false}
      onLibrary={onLibrary}
      onCheckConnection={onCheckConnection}
    />,
  );
  expect(mocks.options).not.toHaveBeenCalled();
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Map unavailable offline' })).toBeVisible();
  expect(screen.queryByRole('group', { name: 'Map controls' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Map style')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'My routes' }));
  fireEvent.click(screen.getByRole('button', { name: 'Retry map' }));
  expect(onLibrary).toHaveBeenCalledOnce();
  expect(onCheckConnection).toHaveBeenCalledOnce();
});

it('recreates the map and restores route layers when connectivity returns', () => {
  const segments: [number, number][][] = [
    [
      [11.4, 47.26],
      [11.41, 47.27],
    ],
  ];
  const { rerender } = render(<RouteMap {...props} segments={segments} />);
  act(() => mocks.handlers.get('load')?.());
  rerender(<RouteMap {...props} segments={segments} online={false} />);
  expect(mocks.remove).toHaveBeenCalledOnce();
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
  rerender(<RouteMap {...props} segments={segments} online />);
  expect(mocks.options).toHaveBeenCalledTimes(2);
  act(() => mocks.handlers.get('load')?.());
  expect(
    screen.queryByRole('heading', { name: 'Map unavailable offline' }),
  ).not.toBeInTheDocument();
  expect(mocks.data).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [
        expect.objectContaining({ geometry: { type: 'LineString', coordinates: segments[0] } }),
      ],
    }),
  );
  expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled();
});

it('draws separate offline track segments and stop markers without a basemap', () => {
  render(
    <RouteMap
      {...props}
      online={false}
      segments={[
        [
          [179, 10],
          [179.5, 11],
        ],
        [
          [-179.5, 11],
          [-179, 10],
        ],
      ]}
      waypoints={[{ id: 'stop', name: 'Rest stop', coordinate: [180, 11] }]}
    />,
  );
  const outline = screen.getByRole('img', { name: 'Offline route outline' });
  expect(outline.querySelectorAll('polyline')).toHaveLength(2);
  expect(Array.from(outline.querySelectorAll('title'), (title) => title.textContent)).toEqual([
    'Rest stop',
    'Finish',
    'Start',
  ]);
  expect(mocks.options).not.toHaveBeenCalled();
});

it('shows a global loader until the map loads, not just until its style loads', () => {
  const { container } = render(<RouteMap {...props} />);
  expect(screen.getByTestId('global-map-loader').parentElement).toBe(document.body);
  expect(screen.getByText('Loading map…')).toBeInTheDocument();
  expect(container.inert).toBe(true);
  act(() => mocks.handlers.get('style.load')?.());
  expect(screen.getByTestId('global-map-loader')).toBeInTheDocument();
  act(() => mocks.handlers.get('load')?.());
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
  expect(container.inert).toBeFalsy();
});
it('defers the blocking loader for startup dialogs without recreating the map', () => {
  const { container, rerender } = render(<RouteMap {...props} loadingOverlayEnabled={false} />);
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
  expect(container.inert).toBeFalsy();
  expect(mocks.options).toHaveBeenCalledOnce();
  rerender(<RouteMap {...props} loadingOverlayEnabled />);
  expect(screen.getByTestId('global-map-loader')).toBeInTheDocument();
  expect(mocks.options).toHaveBeenCalledOnce();
  act(() => mocks.handlers.get('load')?.());
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
});

it('shows the route loader inside the comparison map without locking the background', () => {
  const { container } = render(<RouteMap {...props} comparisonMode />);
  const status = screen.getByRole('status');
  expect(status).toHaveTextContent(/^Loading map…$/);
  expect(status).toHaveClass('comparison-map-loading', 'map-loading-surface');
  expect(status).toHaveAttribute('aria-busy', 'true');
  expect(status.querySelector('.map-loading-route')).toHaveAttribute('aria-hidden', 'true');
  expect(status.querySelector('.animate-spin')).toBeNull();
  expect(container.inert).toBeFalsy();
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
  act(() => mocks.handlers.get('style.load')?.());
  expect(status).toBeInTheDocument();
  act(() => mocks.handlers.get('load')?.());
  expect(status).not.toBeInTheDocument();
});

it('unblocks the application on errors and never leaves an endless loader', async () => {
  const toastError = vi.spyOn(toast, 'error');
  render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('error')?.());
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Dismiss notification' }));
  expect(toastError).toHaveBeenCalledWith('Map unavailable', expect.anything());
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
});
it('releases the global loader after a map loading timeout', () => {
  const toastError = vi.spyOn(toast, 'error');
  vi.useFakeTimers();
  render(<RouteMap {...props} />);
  act(() => vi.advanceTimersByTime(30000));
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
  expect(
    screen.getByText('The map took too long to load. The map provider may be unavailable.'),
  ).toBeInTheDocument();
  expect(toastError).toHaveBeenCalledWith('Map unavailable', expect.anything());
});
it('changes supported styles and restores actual geometry without resetting the camera', () => {
  const segments: [number, number][][] = [
    [
      [11, 47],
      [12, 48],
    ],
  ];
  render(<RouteMap {...props} segments={segments} />);
  act(() => mocks.handlers.get('load')?.());
  const fitCalls = mocks.fit.mock.calls.length;
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  expect(mocks.setStyle).toHaveBeenCalledWith('https://tiles.openfreemap.org/styles/bright');
  expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
  act(() => mocks.handlers.get('style.load')?.());
  expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled();
  expect(mocks.data).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [
        expect.objectContaining({ geometry: { type: 'LineString', coordinates: segments[0] } }),
      ],
    }),
  );
  expect(mocks.fit).toHaveBeenCalledTimes(fitCalls);
  expect(mocks.options).toHaveBeenCalledTimes(1);
});

it('orders navigation before drawing and offers a single ruler tool with contextual undo', () => {
  const toggle = vi.fn(),
    undo = vi.fn();
  render(<RouteMap {...props} manualDrawing onToggleManualDrawing={toggle} onUndo={undo} />);
  act(() => mocks.handlers.get('load')?.());
  const controls = screen.getByRole('group', { name: 'Map controls' });
  expect(
    [...controls.querySelectorAll('button')].map((button) => button.getAttribute('aria-label')),
  ).toEqual([
    'Reset north',
    'Zoom in',
    'Zoom out',
    'Use my location',
    'Fit route',
    'Manual drawing',
    'Undo last point',
    'More map tools',
  ]);
  expect(screen.getAllByRole('button', { name: 'Manual drawing' })).toHaveLength(1);
  const tool = screen.getByRole('button', { name: 'Manual drawing' });
  expect(tool).toHaveAttribute('aria-pressed', 'true');
  expect(tool.querySelector('svg')).toHaveClass('lucide-ruler');
  fireEvent.click(tool);
  expect(toggle).toHaveBeenCalledTimes(1);
  expect(mocks.canvas?.style.cursor).toBe('crosshair');
  fireEvent.keyDown(mocks.canvas!, { key: 'z', ctrlKey: true });
  expect(undo).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Undo last point' }));
  expect(undo).toHaveBeenCalledTimes(2);
});

it('orders icon-only Standard before Light and keeps accessible map and sun labels', () => {
  render(<RouteMap {...props} />);
  expect(screen.queryByRole('combobox', { name: 'Map style' })).not.toBeInTheDocument();
  expect(screen.getAllByRole('radio').map((item) => item.getAttribute('aria-label'))).toEqual([
    'Standard',
    'Light',
    'OpenCycleMap',
  ]);
  expect(screen.getAllByRole('radio').map((item) => item.textContent)).toEqual(['', '', '']);
  for (const [label, iconClass] of [
    ['Standard', 'lucide-map'],
    ['Light', 'lucide-sun'],
    ['OpenCycleMap', 'lucide-bike'],
  ]) {
    const icon = screen.getByRole('radio', { name: label }).querySelector('svg');
    expect(icon).toHaveClass(iconClass);
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon).toHaveAttribute('width', '20');
    expect(icon).toHaveAttribute('height', '20');
  }
});

it('enables OpenCycleMap only with a configured key and persists the selected provider', () => {
  vi.stubEnv('VITE_THUNDERFOREST_API_KEY', '0123456789abcdef0123456789abcdef');
  render(<RouteMap {...props} />);
  const cycle = screen.getByRole('radio', { name: 'OpenCycleMap' });
  expect(cycle).toBeEnabled();
  act(() => mocks.handlers.get('load')?.());
  fireEvent.click(cycle);
  expect(mocks.setStyle).toHaveBeenLastCalledWith(
    expect.objectContaining({
      sources: {
        thunderforest: expect.objectContaining({
          tiles: [
            'https://api.thunderforest.com/cycle/{z}/{x}/{y}.png?apikey=0123456789abcdef0123456789abcdef',
          ],
          attribution: expect.stringContaining('OpenStreetMap contributors'),
        }),
      },
    }),
  );
  expect(loadPreferences().style).toBe('cycle');
});

it.each([
  ['Standard', BRIGHT_MAP_STYLE, '/osm-standard.json', 'standard'],
  ['Light', '/osm-standard.json', BRIGHT_MAP_STYLE, 'bright'],
  ['OpenCycleMap', '/osm-standard.json', null, 'cycle'],
] as const)(
  'switches to %s when clicking its icon or button surface',
  async (label, initialStyle, mapStyle, preference) => {
    vi.stubEnv('VITE_THUNDERFOREST_API_KEY', '0123456789abcdef0123456789abcdef');
    savePreferences({ style: initialStyle === BRIGHT_MAP_STYLE ? 'bright' : 'standard' });
    render(<RouteMap {...props} />);
    act(() => mocks.handlers.get('load')?.());

    const button = screen.getByRole('radio', { name: label });
    const user = userEvent.setup();
    await user.click(button.querySelector('svg')!);

    expect(button).toHaveAttribute('data-state', 'on');
    if (label === 'OpenCycleMap') {
      expect(mocks.setStyle).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sources: expect.objectContaining({ thunderforest: expect.anything() }),
        }),
      );
    } else {
      expect(mocks.setStyle).toHaveBeenLastCalledWith(mapStyle);
    }
    expect(loadPreferences().style).toBe(preference);

    const other = screen.getByRole('radio', {
      name: label === 'Standard' ? 'Light' : 'Standard',
    });
    await user.click(other);
    await user.click(button);
    expect(button).toHaveAttribute('data-state', 'on');
    expect(loadPreferences().style).toBe(preference);
  },
);

it('switches map styles with the radio group keyboard controls', async () => {
  vi.stubEnv('VITE_THUNDERFOREST_API_KEY', '0123456789abcdef0123456789abcdef');
  render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')?.());
  const standard = screen.getByRole('radio', { name: 'Standard' });
  const user = userEvent.setup();
  standard.focus();
  await user.keyboard('{ArrowRight}');
  await user.click(screen.getByRole('radio', { name: 'Light' }));

  expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('data-state', 'on');
  expect(mocks.setStyle).toHaveBeenLastCalledWith(BRIGHT_MAP_STYLE);
  expect(loadPreferences().style).toBe('bright');
});

it('shows the OpenCycleMap legend in map tools only while that basemap is selected', async () => {
  const user = userEvent.setup();
  render(<RouteMap {...props} />);
  await user.click(screen.getByRole('button', { name: 'More map tools' }));
  expect(screen.queryByRole('region', { name: 'OpenCycleMap legend' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close map tools' }));

  vi.stubEnv('VITE_THUNDERFOREST_API_KEY', '0123456789abcdef0123456789abcdef');
  cleanup();
  render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')?.());
  await user.click(screen.getByRole('radio', { name: 'OpenCycleMap' }));
  await user.click(screen.getByRole('button', { name: 'More map tools' }));

  const legend = screen.getByRole('region', { name: 'OpenCycleMap legend' });
  expect(legend).toHaveTextContent('Signed and numbered routes, where mapped.');
  expect(legend).toHaveTextContent('Bike parking, shops and repair stands');
  expect(legend).toHaveTextContent('Map symbols are not selectable.');
  expect(within(legend).getByRole('link', { name: 'About OpenCycleMap ↗' })).toHaveAttribute(
    'href',
    'https://www.thunderforest.com/maps/opencyclemap/',
  );
});

it('disables OpenCycleMap without a Thunderforest key while keeping other map styles usable', () => {
  vi.stubEnv('VITE_THUNDERFOREST_API_KEY', '');
  render(<RouteMap {...props} />);
  expect(screen.getByRole('radio', { name: 'OpenCycleMap' })).toBeDisabled();
  expect(screen.getByRole('radio', { name: 'Standard' })).toBeEnabled();
  expect(screen.getByRole('radio', { name: 'Light' })).toBeEnabled();
});

it.each(['standard', 'custom'] as const)(
  'uses the configured provider as Standard for saved %s preferences without a Custom option',
  (style) => {
    vi.stubEnv('VITE_MAP_STYLE', '/custom-style.json');
    savePreferences({ style });
    render(<RouteMap {...props} />);
    expect(screen.queryByRole('combobox', { name: 'Map style' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((item) => item.getAttribute('aria-label'))).toEqual([
      'Standard',
      'Light',
      'OpenCycleMap',
    ]);
    expect(screen.getAllByRole('radio').map((item) => item.textContent)).toEqual(['', '', '']);
    expect(screen.getByRole('radio', { name: 'Standard' })).toHaveAttribute('data-state', 'on');
    expect(screen.getByRole('radio', { name: 'Standard' }).querySelector('svg')).toHaveClass(
      'lucide-map',
    );
    act(() => mocks.handlers.get('load')?.());
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
    expect(mocks.setStyle).toHaveBeenLastCalledWith(BRIGHT_MAP_STYLE);
    fireEvent.click(screen.getByRole('radio', { name: 'Standard' }));
    expect(mocks.setStyle).toHaveBeenLastCalledWith('/custom-style.json');
    expect(loadPreferences().style).toBe('standard');
  },
);

it('keeps both options distinct when the configured provider is Bright', () => {
  vi.stubEnv('VITE_MAP_STYLE', BRIGHT_MAP_STYLE);
  render(<RouteMap {...props} />);
  expect(screen.getAllByRole('radio')).toHaveLength(3);
  expect(screen.getByRole('radio', { name: 'Standard' })).toHaveAttribute('data-state', 'off');
  expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('data-state', 'on');
});

it('shows the Standard selection after an invalid saved provider falls back to OSM', async () => {
  vi.stubEnv('VITE_MAP_STYLE', 'invalid-style');
  savePreferences({ style: 'custom' });
  render(<RouteMap {...props} />);
  expect(mocks.options).toHaveBeenCalledWith(
    expect.objectContaining({ style: '/osm-standard.json' }),
  );
  expect(screen.queryByRole('combobox', { name: 'Map style' })).not.toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Standard' })).toHaveAttribute('data-state', 'on');
  expect(
    await screen.findByText('The saved map style is unavailable. The standard map is being used.'),
  ).toBeInTheDocument();
});

it('uses the configured MapLibre style and source attribution without Mapbox credentials', () => {
  vi.stubEnv('VITE_MAP_STYLE', '/test-style.json');
  render(<RouteMap {...props} />);
  expect(mocks.options).toHaveBeenCalledWith(
    expect.objectContaining({ style: '/test-style.json', attributionControl: false }),
  );
  expect(mocks.options.mock.calls[0][0]).not.toHaveProperty('accessToken');
  expect(mocks.options.mock.calls[0][0]).not.toHaveProperty('logoPosition');
  expect(mocks.attribution).toHaveBeenCalledWith({ compact: false });
  expect(mocks.control).toHaveBeenCalledWith(expect.anything(), 'bottom-right');
});

it('shows persistent configuration UI for an unsupported map style', async () => {
  vi.stubEnv('VITE_MAP_STYLE', 'mapbox://styles/mapbox/outdoors-v12');
  render(<RouteMap {...props} />);
  expect(mocks.options).not.toHaveBeenCalled();
  expect(await screen.findByRole('alert')).toHaveTextContent('VITE_MAP_STYLE');
  expect(screen.getByText('Map configuration error')).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('Offline basemaps are not supported');
  expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Use my location' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Dismiss notification' })).not.toBeInTheDocument();
});

it.each(['', 'test-only-not-a-real-ors-key'])(
  'initializes the map independently of routing key %s',
  (key) => {
    vi.stubEnv('VITE_ORS_API_KEY', key);
    render(<RouteMap {...props} />);
    expect(mocks.options).toHaveBeenCalledTimes(1);
    expect(mocks.options.mock.calls[0][0]).not.toHaveProperty('accessToken');
    act(() => mocks.handlers.get('load')?.());
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  },
);

it('preserves pointer editing, marker cleanup and read-only view mode', () => {
  const waypoints = [{ id: 'stop', name: 'Stop', coordinate: [11, 47] as [number, number] }];
  const { rerender } = render(<RouteMap {...props} waypoints={waypoints} />);
  act(() => mocks.handlers.get('load')!());
  expect(screen.getByText('Click to add a stop. Drag a stop or the route.')).toBeVisible();
  act(() => mocks.handlers.get('click')!({ lngLat: { lng: 12, lat: 48 } }));
  expect(props.onAdd).toHaveBeenCalledWith([12, 48]);
  expect(mocks.markerOptions).toHaveBeenLastCalledWith(
    expect.objectContaining({ draggable: true }),
  );
  act(() => mocks.markerDrag[0]());
  expect(props.onMove).toHaveBeenCalledWith('stop', [13, 49]);
  const element = mocks.markerOptions.mock.calls[0][0].element as HTMLButtonElement;
  expect(element).toHaveAttribute('aria-label', 'Stop — drag to reposition');
  const bubble = vi.fn();
  document.body.addEventListener('click', bubble);
  document.body.append(element);
  fireEvent.click(element);
  expect(bubble).not.toHaveBeenCalled();
  element.remove();
  document.body.removeEventListener('click', bubble);
  rerender(<RouteMap {...props} waypoints={waypoints} editable={false} />);
  expect(mocks.markerRemove).toHaveBeenCalledOnce();
  expect(mocks.markerOptions).toHaveBeenLastCalledWith(
    expect.objectContaining({ draggable: false }),
  );
  props.onAdd.mockClear();
  act(() => mocks.handlers.get('click')!({ lngLat: { lng: 12, lat: 48 } }));
  expect(props.onAdd).not.toHaveBeenCalled();
  expect(
    screen.queryByText('Click to add a stop. Drag a stop or the route.'),
  ).not.toBeInTheDocument();
  expect(mocks.options).toHaveBeenCalledOnce();
});

it('keeps separate route segments and ignores isolated points in the map line source', () => {
  render(
    <RouteMap
      {...props}
      segments={[
        [
          [11, 47],
          [12, 48],
        ],
        [[13, 49]],
        [
          [14, 50],
          [15, 51],
        ],
      ]}
    />,
  );
  act(() => mocks.handlers.get('load')!());
  expect(mocks.data).toHaveBeenLastCalledWith({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: [
            [11, 47],
            [12, 48],
          ],
        },
      },
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: [
            [14, 50],
            [15, 51],
          ],
        },
      },
    ],
  });
});

it('locks pitch, disables pan inertia and double-click zoom while retaining 2D rotation', () => {
  render(<RouteMap {...props} />);
  expect(mocks.options).toHaveBeenCalledWith(
    expect.objectContaining({
      pitch: 0,
      maxPitch: 0,
      pitchWithRotate: false,
      touchPitch: false,
      dragPan: { maxSpeed: 0 },
      doubleClickZoom: false,
    }),
  );
  expect(mocks.options.mock.calls[0][0].dragRotate).not.toBe(false);
  expect(mocks.options.mock.calls[0][0].touchZoomRotate).not.toBe(false);
  savePreferences({ camera: { center: [8, 46], zoom: 12, bearing: 40, pitch: 60 } });
  expect(mocks.jump).toHaveBeenLastCalledWith({ center: [8, 46], zoom: 12, bearing: 40, pitch: 0 });
});

it('suppresses touch gesture clicks until all fingers release and avoids double-tap duplicates', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
  render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')?.());
  const event = (type: string, count: number) => ({
    type,
    lngLat: { lng: 1, lat: 2 },
    point: { x: 20, y: 20 },
    originalEvent: {
      type,
      touches: Array.from({ length: count }, () => ({})),
    } as unknown as TouchEvent,
  });
  act(() => mocks.handlers.get('touchstart')?.(event('touchstart', 2)));
  act(() => mocks.handlers.get('click')?.(event('touchend', 1)));
  act(() => mocks.handlers.get('touchend')?.(event('touchend', 1)));
  now.mockReturnValue(2000);
  act(() => mocks.handlers.get('click')?.(event('touchend', 1)));
  expect(props.onAdd).not.toHaveBeenCalled();
  act(() => mocks.handlers.get('touchend')?.(event('touchend', 0)));
  act(() => mocks.handlers.get('click')?.(event('touchend', 0)));
  expect(props.onAdd).not.toHaveBeenCalled();
  now.mockReturnValue(2400);
  act(() => mocks.handlers.get('click')?.(event('touchend', 0)));
  expect(props.onAdd).toHaveBeenCalledOnce();
  now.mockReturnValue(2500);
  act(() => mocks.handlers.get('click')?.(event('touchend', 0)));
  expect(props.onAdd).toHaveBeenCalledOnce();
});

it('does not append a second waypoint for a mouse double-click', () => {
  render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')?.());
  const click = (detail: number) =>
    mocks.handlers.get('click')?.({
      lngLat: { lng: 1, lat: 2 },
      point: { x: 20, y: 20 },
      originalEvent: new MouseEvent('click', { detail }),
    });
  act(() => click(1));
  act(() => click(2));
  expect(props.onAdd).toHaveBeenCalledOnce();
});

it('starts from the saved view, persists completed map movement and restores it on remount', () => {
  const saved = { center: [25, 54], zoom: 7, bearing: 2, pitch: 0 };
  localStorage.setItem(MAP_VIEW_KEY, JSON.stringify(saved));
  render(<RouteMap {...props} />);
  expect(mocks.options).toHaveBeenCalledWith(expect.objectContaining(saved));
  act(() => mocks.handlers.get('moveend')!());
  const moved = { center: [12, 48], zoom: 10, bearing: 20, pitch: 0 };
  expect(JSON.parse(localStorage.getItem(MAP_VIEW_KEY)!)).toEqual(moved);
  cleanup();
  render(<RouteMap {...props} />);
  expect(mocks.options).toHaveBeenLastCalledWith(expect.objectContaining(moved));
});
it('fits an opened route instead of leaving the saved area onscreen', () => {
  localStorage.setItem(
    MAP_VIEW_KEY,
    JSON.stringify({ center: [25, 54], zoom: 7, bearing: 0, pitch: 0 }),
  );
  const routeProps = {
    ...props,
    segments: [
      [
        [11, 47],
        [12, 48],
      ],
    ] as [number, number][][],
  };
  render(<RouteMap {...routeProps} fitToken={1} />);
  act(() => mocks.handlers.get('load')!());
  expect(mocks.fit).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ maxZoom: 15 }),
  );
});
it('keeps the camera unchanged during point edits and only fits an explicit request once', () => {
  const point = { id: 'start', name: 'Start', coordinate: [11, 47] as [number, number] };
  const { rerender } = render(<RouteMap {...props} waypoints={[point]} />);
  act(() => mocks.handlers.get('load')!());
  expect(mocks.fit).not.toHaveBeenCalled();
  const next = {
    ...props,
    waypoints: [point, { ...point, id: 'finish', coordinate: [12, 48] as [number, number] }],
    segments: [
      [
        [11, 47],
        [12, 48],
      ],
    ] as [number, number][][],
  };
  rerender(<RouteMap {...next} />);
  expect(mocks.fit).not.toHaveBeenCalled();
  rerender(<RouteMap {...next} fitToken={1} />);
  expect(mocks.fit).toHaveBeenCalledOnce();
  rerender(<RouteMap {...next} fitToken={1} waypoints={[point]} segments={[]} />);
  act(() => mocks.handlers.get('style.load')!());
  expect(mocks.fit).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Fit route' }));
  expect(mocks.fit).toHaveBeenCalledTimes(2);
});

it.each([true, false])('location recenters without adding a stop (editable: %s)', (editable) => {
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (success: PositionCallback) =>
        success({ coords: { longitude: 13, latitude: 49 } } as GeolocationPosition),
    },
  });
  render(<RouteMap {...props} editable={editable} />);
  act(() => mocks.handlers.get('load')!());
  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }));
  expect(mocks.fly).toHaveBeenCalledWith(expect.objectContaining({ center: [13, 49] }));
  expect(mocks.fly.mock.lastCall![0]).not.toHaveProperty('zoom');
  expect(mocks.markerOptions).toHaveBeenCalledWith({
    element: expect.objectContaining({ className: 'user-location-marker' }),
  });
  expect(mocks.markerPosition).toHaveBeenLastCalledWith([13, 49]);
  expect(props.onAdd).not.toHaveBeenCalled();
});

it('updates a single location dot, preserves closer zoom and removes the dot on unmount', () => {
  let success: PositionCallback = () => {};
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (callback: PositionCallback) => {
        success = callback;
      },
    },
  });
  mocks.zoom = 16;
  const { unmount } = render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')!());
  const button = screen.getByRole('button', { name: 'Use my location' });
  fireEvent.click(button);
  expect(button).toBeDisabled();
  act(() => success({ coords: { longitude: 13, latitude: 49 } } as GeolocationPosition));
  fireEvent.click(button);
  act(() => success({ coords: { longitude: 14, latitude: 50 } } as GeolocationPosition));
  expect(mocks.markerOptions).toHaveBeenCalledOnce();
  expect(mocks.markerPosition).toHaveBeenLastCalledWith([14, 50]);
  expect(mocks.fly).toHaveBeenLastCalledWith(expect.objectContaining({ center: [14, 50] }));
  expect(props.onAdd).not.toHaveBeenCalled();
  expect(props.onMove).not.toHaveBeenCalled();
  unmount();
  expect(mocks.markerRemove).toHaveBeenCalledOnce();
});

it('updates the accuracy circle and restores it after changing map style', () => {
  let accuracy = 250;
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (success: PositionCallback) =>
        success({ coords: { longitude: 13, latitude: 49, accuracy } } as GeolocationPosition),
    },
  });
  render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')!());
  expect(mocks.layer).toHaveBeenCalledWith({
    id: 'location-accuracy-fill',
    type: 'fill',
    source: 'location-accuracy',
    paint: { 'fill-color': '#2684ff', 'fill-opacity': 0.16 },
  });
  const button = screen.getByRole('button', { name: 'Use my location' });
  fireEvent.click(button);
  const first = mocks.accuracyData.mock.lastCall![0];
  expect(first.features[0].geometry.coordinates[0]).toHaveLength(65);
  accuracy = 100;
  fireEvent.click(button);
  const updated = mocks.accuracyData.mock.lastCall![0];
  expect(updated).not.toEqual(first);
  mocks.sourceInstalled = false;
  mocks.accuracyInstalled = false;
  act(() => mocks.handlers.get('style.load')!());
  expect(mocks.source).toHaveBeenCalledWith('location-accuracy', {
    type: 'geojson',
    data: updated,
  });
  accuracy = NaN;
  fireEvent.click(button);
  expect(mocks.accuracyData).toHaveBeenLastCalledWith({
    type: 'FeatureCollection',
    features: [],
  });
  expect(mocks.markerOptions).toHaveBeenCalledOnce();
  expect(props.onAdd).not.toHaveBeenCalled();
});

it('ignores a location response after the map is unmounted', () => {
  let success: PositionCallback = () => {};
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (callback: PositionCallback) => {
        success = callback;
      },
    },
  });
  const { unmount } = render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')!());
  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }));
  unmount();
  act(() => success({ coords: { longitude: 13, latitude: 49 } } as GeolocationPosition));
  expect(mocks.markerOptions).not.toHaveBeenCalled();
  expect(mocks.fly).not.toHaveBeenCalled();
});

it('switches map controls and existing warnings without recreating or refitting the map', async () => {
  const routeProps = {
    ...props,
    segments: [
      [
        [11, 47],
        [12, 48],
      ],
    ] as [number, number][][],
  };
  render(<RouteMap {...routeProps} />);
  act(() => mocks.handlers.get('load')!());
  act(() => mocks.handlers.get('error')!());
  const fitCalls = mocks.fit.mock.calls.length;
  await act(async () => {
    await i18n.changeLanguage('ru');
  });
  expect(screen.getAllByRole('radio').map((item) => item.getAttribute('aria-label'))).toEqual([
    'Стандартная',
    'Светлая',
    'OpenCycleMap',
  ]);
  expect(screen.getAllByRole('radio').map((item) => item.textContent)).toEqual(['', '', '']);
  expect(screen.getByRole('button', { name: 'Моё местоположение' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Показать весь маршрут' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Приблизить' })).toHaveAttribute('title', 'Приблизить');
  expect(await screen.findByText(/Часть карты не загрузилась/)).toBeInTheDocument();
  expect(mocks.options).toHaveBeenCalledTimes(1);
  expect(mocks.remove).not.toHaveBeenCalled();
  expect(mocks.fit).toHaveBeenCalledTimes(fitCalls);
});
it('keeps working and shows a nonfatal notice when local storage is blocked', async () => {
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw new DOMException('Blocked');
  });
  render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('moveend')!());
  expect(await screen.findByRole('alert')).toHaveTextContent('The map view could not be saved');
});

it('updates route colors without touching the vector basemap or recreating or refitting the map', () => {
  const { rerender } = render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')!());
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-color', '#286046');
  const fitCalls = mocks.fit.mock.calls.length;
  mocks.theme = 'dark';
  rerender(<RouteMap {...props} />);
  expect(mocks.paint.mock.calls.every(([layer]) => layer.startsWith('route-'))).toBe(true);
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-color', '#9bc5a7');
  expect(mocks.options).toHaveBeenCalledTimes(1);
  expect(mocks.fit).toHaveBeenCalledTimes(fitCalls);
  expect(mocks.remove).not.toHaveBeenCalled();
});

it('updates route colors when the visual style changes', () => {
  const { rerender } = render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')!());
  mocks.look = 'vice';
  mocks.theme = 'light';
  rerender(<RouteMap {...props} />);
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-color', '#e0127a');
  expect(mocks.paint).toHaveBeenCalledWith('route-casing', 'line-color', '#fff8f4');
  mocks.theme = 'dark';
  rerender(<RouteMap {...props} />);
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-color', '#ff4fd8');
  expect(mocks.paint).toHaveBeenCalledWith('route-casing', 'line-color', '#120814');
  mocks.look = 'newyear';
  mocks.theme = 'light';
  rerender(<RouteMap {...props} />);
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-color', '#c41e3a');
  mocks.theme = 'dark';
  rerender(<RouteMap {...props} />);
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-color', '#f5d76e');
  mocks.look = 'cobalt';
  rerender(<RouteMap {...props} />);
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-color', '#8acbff');
  expect(mocks.paint).toHaveBeenCalledWith('route-casing', 'line-color', '#0a1630');
  mocks.theme = 'light';
  rerender(<RouteMap {...props} />);
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-color', '#234dcc');
  expect(mocks.paint).toHaveBeenCalledWith('route-casing', 'line-color', '#f7faff');
  mocks.look = 'default';
  mocks.theme = 'light';
  rerender(<RouteMap {...props} />);
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-color', '#286046');
});

it('does not duplicate the planner GPX import action on the map', () => {
  render(<RouteMap {...props} />);
  expect(screen.queryByRole('button', { name: 'Import GPX on map' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Import GPX' })).not.toBeInTheDocument();
});

it.each([false, true])(
  'keeps the map issue link only in the tools menu (compact: %s)',
  async (compact) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: compact && query === '(max-width: 700px)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const user = userEvent.setup();
    const { container } = render(<RouteMap {...props} />);
    act(() => mocks.handlers.get('load')!());
    expect(container.querySelector('.map-issue')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Report a map issue ↗' })).not.toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: 'More map tools' });
    await user.click(trigger);
    const panel = screen.getByRole('dialog', { name: 'Map controls' });
    const report = within(panel).getByRole('link', { name: 'Report a map issue ↗' });
    expect(report).toHaveAttribute('href', 'https://www.openstreetmap.org/');
    expect(report).toHaveAttribute('target', '_blank');
    expect(report).toHaveAttribute('rel', 'noreferrer');
    expect(screen.getAllByRole('link', { name: 'Report a map issue ↗' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Zoom in' })).toHaveLength(1);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('link', { name: 'Report a map issue ↗' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  },
);

it('keeps two primary mobile controls and exposes secondary tools in a dismissible panel', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(max-width: 700px)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const user = userEvent.setup();
  const toggle = vi.fn();
  render(<RouteMap {...props} onToggleManualDrawing={toggle} />);
  act(() => mocks.handlers.get('load')!());
  const controls = screen.getByRole('group', { name: 'Map controls' });
  expect(within(controls).getAllByRole('button')).toHaveLength(3);
  expect(screen.queryByRole('button', { name: 'Zoom in' })).not.toBeInTheDocument();
  const trigger = screen.getByRole('button', { name: 'More map tools' });
  await user.click(trigger);
  const panel = screen.getByRole('dialog', { name: 'Map controls' });
  await user.click(within(panel).getByRole('button', { name: 'Zoom in' }));
  expect(mocks.zoomIn).toHaveBeenCalledOnce();
  await user.click(within(panel).getByRole('button', { name: 'Reset north' }));
  expect(mocks.ease).toHaveBeenCalledWith(expect.objectContaining({ bearing: 0 }));
  await user.click(within(panel).getByRole('button', { name: 'Manual drawing' }));
  expect(toggle).toHaveBeenCalledOnce();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Map controls' })).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it('uses accessible shadcn buttons for zooming after the map loads', () => {
  render(<RouteMap {...props} />);
  expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
  act(() => mocks.handlers.get('load')!());
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
  expect(mocks.zoomIn).toHaveBeenCalledOnce();
  expect(mocks.zoomOut).toHaveBeenCalledOnce();
});

it('disables map camera animation when reduced motion is requested', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
  }));
  render(
    <RouteMap
      {...props}
      fitToken={1}
      segments={[
        [
          [11, 47],
          [12, 48],
        ],
      ]}
    />,
  );
  act(() => mocks.handlers.get('load')!());
  expect(mocks.fit).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ duration: 0 }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  expect(mocks.zoomIn).toHaveBeenCalledWith({ duration: 0 });
  fireEvent.click(screen.getByRole('button', { name: 'Reset north' }));
  expect(mocks.ease).toHaveBeenCalledWith({ bearing: 0, duration: 0 });
  fireEvent.click(screen.getByRole('button', { name: 'Fit route' }));
  expect(mocks.fit).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.objectContaining({ duration: 0 }),
  );
});

it('initializes saved symbolic style and camera before constructing the map', () => {
  const camera = { center: [8, 46] as [number, number], zoom: 7, bearing: 12, pitch: 20 };
  savePreferences({ style: 'bright', camera });
  render(<RouteMap {...props} />);
  expect(mocks.options).toHaveBeenCalledWith(
    expect.objectContaining({
      ...camera,
      pitch: 0,
      style: 'https://tiles.openfreemap.org/styles/bright',
    }),
  );
  expect(localStorage.getItem(PREFERENCES_KEY)).not.toContain('https://');
});
it('falls back once for an unavailable saved style, warns and retains manual retry', async () => {
  savePreferences({ style: 'bright' });
  render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('error')?.());
  expect(mocks.setStyle).toHaveBeenCalledTimes(1);
  expect(mocks.setStyle).toHaveBeenLastCalledWith('/osm-standard.json');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The saved map style is unavailable. The standard map is being used.',
  );
  act(() => mocks.handlers.get('style.load')?.());
  expect(screen.getByRole('alert')).toBeInTheDocument();
  act(() => mocks.handlers.get('error')?.());
  expect(mocks.setStyle).toHaveBeenCalledTimes(1);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry map' }));
  expect(mocks.setStyle).toHaveBeenCalledTimes(2);
});
it('uses standard with a warning when the saved custom style is no longer configured', async () => {
  savePreferences({ style: 'custom' });
  render(<RouteMap {...props} />);
  expect(mocks.options).toHaveBeenCalledWith(
    expect.objectContaining({ style: '/osm-standard.json' }),
  );
  expect(
    await screen.findByText('The saved map style is unavailable. The standard map is being used.'),
  ).toBeInTheDocument();
});
it('resets the current camera and style without mutating route geometry', () => {
  savePreferences({ style: 'bright', camera: { center: [8, 46], zoom: 7, bearing: 0, pitch: 0 } });
  render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')?.());
  act(() => {
    expect(resetPreferences()).toBe(true);
  });
  expect(mocks.setStyle).toHaveBeenLastCalledWith('/osm-standard.json');
  expect(mocks.jump).toHaveBeenLastCalledWith(defaultMapView());
  expect(props.onAdd).not.toHaveBeenCalled();
  expect(props.onMove).not.toHaveBeenCalled();
});
it('supports history undo/redo in all editable modes, including disabled history and canvas shortcuts', () => {
  const undo = vi.fn(),
    redo = vi.fn();
  const view = render(<RouteMap {...props} onUndo={undo} onRedo={redo} canUndo canRedo />);
  act(() => mocks.handlers.get('load')?.());
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
  fireEvent.keyDown(mocks.canvas!, { key: 'z', ctrlKey: true });
  fireEvent.keyDown(mocks.canvas!, { key: 'z', metaKey: true, shiftKey: true });
  expect(undo).toHaveBeenCalledTimes(2);
  expect(redo).toHaveBeenCalledTimes(2);
  view.rerender(
    <RouteMap {...props} onUndo={undo} onRedo={redo} canUndo={false} canRedo={false} />,
  );
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled();
  fireEvent.keyDown(mocks.canvas!, { key: 'z', ctrlKey: true });
  expect(undo).toHaveBeenCalledTimes(2);
});
it('uses a wide transparent line hit target and inserts between the correct route stops', () => {
  const onInsert = vi.fn();
  const segments: [number, number][][] = [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0.1],
    ],
  ];
  const waypoints = [
    [0, 0],
    [1, 1],
    [0, 0.1],
  ].map((coordinate, index) => ({
    id: String(index),
    name: String(index),
    coordinate: coordinate as [number, number],
  }));
  render(<RouteMap {...props} segments={segments} waypoints={waypoints} onInsert={onInsert} />);
  act(() => mocks.handlers.get('load')?.());
  expect(mocks.layer).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'route-hit',
      paint: { 'line-width': zoomScaledPixels(28, 28), 'line-opacity': 0 },
    }),
  );
  mocks.query.mockReturnValue([{}]);
  act(() =>
    mocks.handlers.get('click')?.({ lngLat: { lng: 0, lat: 0.5 }, point: { x: 10, y: 10 } }),
  );
  expect(onInsert).toHaveBeenCalledWith([0, 0.5], 2);
  expect(props.onAdd).not.toHaveBeenCalled();
});
it('ignores line insertion after map pan, marker drag and for read-only GPX snapshots', () => {
  const onInsert = vi.fn();
  const segments: [number, number][][] = [
    [
      [0, 0],
      [1, 0],
    ],
  ];
  const waypoints = [
    { id: 'start', name: 'Start', coordinate: [0, 0] as [number, number] },
    { id: 'end', name: 'End', coordinate: [1, 0] as [number, number] },
  ];
  const view = render(
    <RouteMap {...props} segments={segments} waypoints={waypoints} onInsert={onInsert} />,
  );
  act(() => mocks.handlers.get('load')?.());
  mocks.query.mockReturnValue([{}]);
  const click = () =>
    mocks.handlers.get('click')?.({ lngLat: { lng: 0.5, lat: 0 }, point: { x: 10, y: 10 } });
  act(() => {
    mocks.handlers.get('dragstart')?.();
    click();
    mocks.handlers.get('dragend')?.();
    click();
  });
  act(() => {
    mocks.markerDrag[0]();
    click();
  });
  expect(onInsert).not.toHaveBeenCalled();
  expect(props.onAdd).not.toHaveBeenCalled();
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
  view.rerender(
    <RouteMap
      {...props}
      segments={segments}
      waypoints={waypoints}
      onInsert={onInsert}
      editable={false}
    />,
  );
  act(click);
  expect(onInsert).not.toHaveBeenCalled();
});

it('preserves the configured style during unrelated planner/theme changes', () => {
  vi.stubEnv('VITE_MAP_STYLE', '/custom-style.json');
  render(<RouteMap {...props} />);
  act(() => {
    savePreferences({ targetKm: 30, theme: 'dark' });
  });
  expect(mocks.setStyle).not.toHaveBeenCalled();
  expect(screen.getByRole('radio', { name: 'Standard' })).toHaveAttribute('data-state', 'on');
  expect(mocks.options).toHaveBeenCalledWith(
    expect.objectContaining({ style: '/custom-style.json' }),
  );
});
it('allows explicit retry after map construction fails without reviving an endless loader', async () => {
  mocks.options.mockImplementationOnce(() => {
    throw new Error('WebGL unavailable');
  });
  render(<RouteMap {...props} />);
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry map' }));
  expect(mocks.options).toHaveBeenCalledTimes(2);
  act(() => mocks.handlers.get('load')?.());
  expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled();
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
});

const annotationWaypoints = [
  { id: 'a', name: 'Start', coordinate: [0, 0] as [number, number] },
  { id: 'b', name: 'Finish', coordinate: [0.02, 0] as [number, number] },
];
const annotationSegments: [number, number][][] = [
  [
    [0, 0],
    [0.02, 0],
  ],
];

const layerOptions = {
  ...props,
  segments: annotationSegments,
  waypoints: annotationWaypoints,
  directSegments: annotationSegments,
  alternativeSegments: [
    annotationSegments,
    [
      [
        [10, 0],
        [10.02, 0],
      ],
    ] as [number, number][][],
  ],
  highlightSegments: annotationSegments,
  comparisonLayers: [{ segments: annotationSegments, color: '#2563eb', dashed: true }],
  elevationCoordinate: [0.01, 0] as [number, number],
};

function expectUpdatedSources(...ids: string[]) {
  const sources = new Map([
    ['route', mocks.data],
    ['location-accuracy', mocks.accuracyData],
    ...mocks.extraData,
  ]);
  expect(
    [...sources]
      .filter(([, setData]) => setData.mock.calls.length)
      .map(([id]) => id)
      .sort(),
  ).toEqual([...ids].sort());
}

it('updates only the elevation source when elevation hover moves or clears', () => {
  const { rerender } = render(<RouteMap {...layerOptions} />);
  act(() => mocks.handlers.get('load')?.());
  for (const coordinate of [[0.015, 0] as [number, number], null]) {
    vi.clearAllMocks();
    rerender(<RouteMap {...layerOptions} elevationCoordinate={coordinate} />);
    expectUpdatedSources('route-elevation');
    expect(mocks.extraData.get('route-elevation')).toHaveBeenCalledExactlyOnceWith({
      type: 'FeatureCollection',
      features: coordinate
        ? [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: coordinate },
            },
          ]
        : [],
    });
    expect(mocks.paint).not.toHaveBeenCalled();
    expect(mocks.fit).not.toHaveBeenCalled();
    expect(mocks.fly).not.toHaveBeenCalled();
  }
});

it('updates only distance annotations on zoom and no sources on rotation or map pan', () => {
  render(<RouteMap {...layerOptions} />);
  act(() => mocks.handlers.get('load')?.());
  vi.clearAllMocks();
  mocks.zoom = 14;
  act(() => mocks.handlers.get('zoomend')?.());
  expectUpdatedSources('route-annotations');
  expect(mocks.extraData.get('route-annotations')).toHaveBeenCalledOnce();
  expect(mocks.paint).not.toHaveBeenCalled();
  vi.clearAllMocks();
  mocks.bearing = 90;
  act(() => {
    mocks.handlers.get('rotate')?.();
    mocks.handlers.get('dragstart')?.();
    mocks.handlers.get('dragend')?.();
    mocks.handlers.get('moveend')?.();
  });
  expectUpdatedSources();
  expect(mocks.paint).not.toHaveBeenCalled();
});

it('isolates line hover and drag previews from persistent route layers', () => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  render(<RouteMap {...layerOptions} onInsert={vi.fn()} />);
  act(() => mocks.handlers.get('load')?.());
  mocks.query.mockReturnValue([{}]);
  vi.clearAllMocks();
  act(() =>
    mocks.handlers.get('mousemove')?.({
      lngLat: { lng: 0.01, lat: 0 },
      point: { x: 10, y: 0 },
    }),
  );
  act(() => vi.advanceTimersToNextFrame());
  expectUpdatedSources('route-insertion');
  expect(mocks.paint).toHaveBeenCalledExactlyOnceWith('route-hover', 'line-opacity', 0.25);
  vi.clearAllMocks();
  fireEvent.mouseLeave(mocks.canvas!);
  expectUpdatedSources('route-insertion');
  expect(mocks.paint).toHaveBeenCalledExactlyOnceWith('route-hover', 'line-opacity', 0);

  mocks.canvas!.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    right: 100,
    bottom: 100,
    width: 100,
    height: 100,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  const pointer = (type: string, x: number, y: number) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    act(() => (type === 'pointerdown' ? mocks.canvas! : window).dispatchEvent(event));
  };
  pointer('pointerdown', 10, 0);
  for (const y of [20, 30]) {
    vi.clearAllMocks();
    pointer('pointermove', 10, y);
    expectUpdatedSources('route-insertion', 'route-drag-preview');
    expect(mocks.paint).not.toHaveBeenCalled();
    expect(mocks.extraData.get('route-drag-preview')).toHaveBeenCalledExactlyOnceWith({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [0, 0],
              [0.01, y / 1000],
              [0.02, 0],
            ],
          },
        },
      ],
    });
  }
  vi.clearAllMocks();
  fireEvent.keyDown(window, { key: 'Escape' });
  expectUpdatedSources('route-insertion', 'route-drag-preview');
  expect(mocks.extraData.get('route-drag-preview')).toHaveBeenLastCalledWith({
    type: 'FeatureCollection',
    features: [],
  });
});

it('updates stale highlights and opacity independently of comparison and alternative geometry', () => {
  const { rerender } = render(<RouteMap {...layerOptions} />);
  act(() => mocks.handlers.get('load')?.());
  vi.clearAllMocks();
  rerender(<RouteMap {...layerOptions} routeStale />);
  expectUpdatedSources('route-highlight');
  expect(mocks.extraData.get('route-highlight')).toHaveBeenCalledExactlyOnceWith({
    type: 'FeatureCollection',
    features: [],
  });
  for (const [layer, property, opacity] of [
    ['route-line', 'line-opacity', 0.4],
    ['route-casing', 'line-opacity', 0.4 * 0.95],
    ['route-direct-line', 'line-opacity', 0.4],
    ['route-directions', 'text-opacity', 0.4],
    ['route-kilometers', 'text-opacity', 0.4],
  ])
    expect(mocks.paint).toHaveBeenCalledWith(layer, property, opacity);
  expect(mocks.paint).toHaveBeenCalledTimes(5);
  vi.clearAllMocks();
  rerender(<RouteMap {...layerOptions} routeStale comparisonMode />);
  expectUpdatedSources();
  expect(mocks.paint).toHaveBeenCalledTimes(5);
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-opacity', 0);
  vi.clearAllMocks();
  rerender(<RouteMap {...layerOptions} routeStale comparisonMode selectedAlternativeIndex={1} />);
  expectUpdatedSources('route-alternatives');
  expect(mocks.extraData.get('route-alternatives')).toHaveBeenCalledExactlyOnceWith({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: annotationSegments[0] },
      },
    ],
  });
  expect(mocks.paint).not.toHaveBeenCalled();
});

it('waits for style readiness and restores all sources using the latest layer inputs', () => {
  const { rerender } = render(<RouteMap {...layerOptions} />);
  expectUpdatedSources();
  act(() => mocks.handlers.get('load')?.());
  const oldSources = [...mocks.extraData.values(), mocks.data, mocks.accuracyData];
  mocks.setStyle.mockImplementationOnce(() => {
    mocks.sourceInstalled = false;
    mocks.accuracyInstalled = false;
    mocks.extraData.clear();
  });
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  vi.clearAllMocks();
  const elevationCoordinate: [number, number] = [0.015, 0];
  const proposalCoordinates: [number, number][] = [
    [0.015, 0],
    [0.03, 0.01],
  ];
  rerender(
    <RouteMap
      {...layerOptions}
      elevationCoordinate={elevationCoordinate}
      proposalCoordinates={proposalCoordinates}
      routeStale
    />,
  );
  for (const source of oldSources) expect(source).not.toHaveBeenCalled();
  expect(mocks.paint).not.toHaveBeenCalled();
  act(() => mocks.handlers.get('style.load')?.());
  expectUpdatedSources(
    'route',
    'route-direct',
    'route-alternatives',
    'route-annotations',
    'route-insertion',
    'route-drag-preview',
    'route-elevation',
    'route-highlight',
    'route-comparison',
    'route-proposal',
  );
  for (const source of oldSources.slice(0, -2)) expect(source).not.toHaveBeenCalled();
  expect(mocks.extraData.get('route-elevation')).toHaveBeenCalledExactlyOnceWith({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: elevationCoordinate },
      },
    ],
  });
  expect(mocks.extraData.get('route-highlight')).toHaveBeenCalledExactlyOnceWith({
    type: 'FeatureCollection',
    features: [],
  });
  expect(mocks.extraData.get('route-comparison')).toHaveBeenCalledExactlyOnceWith({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { color: '#2563eb', direct: true },
        geometry: { type: 'LineString', coordinates: annotationSegments[0] },
      },
    ],
  });
  expect(mocks.extraData.get('route-proposal')).toHaveBeenCalledExactlyOnceWith({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: proposalCoordinates },
      },
      ...proposalCoordinates.map((coordinates) => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates },
      })),
    ],
  });
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-opacity', 0.4);
  expect(mocks.options).not.toHaveBeenCalled();
  expect(mocks.fit).not.toHaveBeenCalled();
});

it('isolates waypoint drag previews from persistent route layers', () => {
  render(<RouteMap {...layerOptions} />);
  act(() => mocks.handlers.get('load')?.());
  const handlers = mocks.markerHandlers[0];
  for (const event of ['dragstart', 'drag', 'dragend']) {
    vi.clearAllMocks();
    act(() => handlers.get(event)?.());
    expectUpdatedSources('route-insertion', 'route-drag-preview');
    expect(mocks.paint).not.toHaveBeenCalled();
  }
  expect(props.onMove).toHaveBeenCalledWith('a', [13, 49]);
});

it('fits only the requested section geometry once and allows a close detour zoom', () => {
  const fitSegments: [number, number][][] = [
    [
      [0, 0],
      [0, 1],
      [1, 1],
    ],
  ];
  const options = {
    ...props,
    segments: [
      [
        [0, 0],
        [10, 10],
      ],
    ] as [number, number][][],
    fitSegments,
    fitMaxZoom: 18,
    fitToken: 1,
  };
  const { rerender } = render(<RouteMap {...options} />);
  act(() => mocks.handlers.get('load')?.());
  expect(mocks.boundsExtend.mock.calls.map(([coordinate]) => coordinate)).toEqual(
    fitSegments.flat(),
  );
  expect(mocks.fit).toHaveBeenCalledExactlyOnceWith(
    expect.anything(),
    expect.objectContaining({ maxZoom: 18 }),
  );
  rerender(
    <RouteMap
      {...options}
      segments={[
        [
          [2, 2],
          [3, 3],
        ],
      ]}
    />,
  );
  expect(mocks.fit).toHaveBeenCalledOnce();
});

it.each([0, 1, 2])(
  'previews adjacent lines when dragging existing waypoint %s and commits only on release',
  (index) => {
    const waypoints = [
      annotationWaypoints[0],
      { id: 'middle', name: 'Middle', coordinate: [0.01, 0] as [number, number] },
      annotationWaypoints[1],
    ];
    render(<RouteMap {...props} waypoints={waypoints} segments={annotationSegments} />);
    act(() => mocks.handlers.get('load')?.());
    const handlers = mocks.markerHandlers[index];
    act(() => handlers.get('dragstart')?.());
    act(() => handlers.get('drag')?.());
    const element = mocks.markerOptions.mock.calls[index][0].element;
    expect(element).toHaveClass('waypoint-marker-dragging');
    const coordinates = [
      ...(index > 0 ? [waypoints[index - 1].coordinate] : []),
      [13, 49],
      ...(index < 2 ? [waypoints[index + 1].coordinate] : []),
    ];
    expect(mocks.extraData.get('route-drag-preview')).toHaveBeenLastCalledWith(
      expect.objectContaining({
        features: [
          expect.objectContaining({
            geometry: {
              type: 'LineString',
              coordinates,
            },
          }),
        ],
      }),
    );
    expect(props.onMove).not.toHaveBeenCalled();
    act(() =>
      mocks.handlers.get('mousemove')?.({ lngLat: { lng: 13, lat: 49 }, point: { x: 20, y: 20 } }),
    );
    expect(mocks.canvas!.style.cursor).toBe('grabbing');
    act(() => handlers.get('dragend')?.());
    expect(props.onMove).toHaveBeenCalledExactlyOnceWith(waypoints[index].id, [13, 49]);
    expect(element).not.toHaveClass('waypoint-marker-dragging');
    expect(mocks.extraData.get('route-drag-preview')).toHaveBeenLastCalledWith({
      type: 'FeatureCollection',
      features: [],
    });
  },
);

it.each(['escape', 'blur', 'readonly'])(
  'cancels marker previews on %s without moving a waypoint',
  (reason) => {
    const options = { ...props, segments: annotationSegments, waypoints: annotationWaypoints };
    const { rerender } = render(<RouteMap {...options} />);
    act(() => mocks.handlers.get('load')?.());
    const handlers = mocks.markerHandlers[0];
    act(() => handlers.get('dragstart')?.());
    act(() => handlers.get('drag')?.());
    if (reason === 'escape') fireEvent.keyDown(window, { key: 'Escape' });
    if (reason === 'blur') fireEvent.blur(window);
    if (reason === 'readonly') rerender(<RouteMap {...options} editable={false} />);
    act(() => handlers.get('dragend')?.());
    expect(props.onMove).not.toHaveBeenCalled();
    expect(mocks.markerPosition).toHaveBeenLastCalledWith(annotationWaypoints[0].coordinate);
    expect(mocks.extraData.get('route-drag-preview')).toHaveBeenLastCalledWith({
      type: 'FeatureCollection',
      features: [],
    });
  },
);

it('locks detour endpoints while allowing intermediate point edits and a contextual toolbar', () => {
  const onRemoveWaypoint = vi.fn();
  render(
    <RouteMap
      {...props}
      waypoints={annotationWaypoints}
      lockedWaypointIds={[annotationWaypoints[0].id]}
      onRemoveWaypoint={onRemoveWaypoint}
      editingToolbar={<button>Finish detour</button>}
    />,
  );
  act(() => mocks.handlers.get('load')?.());
  const first = mocks.markerOptions.mock.calls[0][0];
  expect(first.draggable).toBe(false);
  expect(mocks.markerOptions.mock.calls[1][0].draggable).toBe(true);
  act(() => mocks.markerDrag[0]());
  expect(props.onMove).not.toHaveBeenCalled();
  fireEvent.click(first.element);
  expect(screen.queryByRole('button', { name: 'Remove waypoint' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Finish detour' })).toBeVisible();
});

it('renders a line-drag preview, commits only on release and suppresses the following map click', () => {
  const onInsert = vi.fn();
  render(
    <RouteMap
      {...props}
      segments={annotationSegments}
      waypoints={annotationWaypoints}
      onInsert={onInsert}
    />,
  );
  act(() => mocks.handlers.get('load')?.());
  mocks.canvas!.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    right: 100,
    bottom: 100,
    width: 100,
    height: 100,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  mocks.query.mockReturnValue([{}]);
  const pointer = (type: string, x: number, y: number) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    act(() => (type === 'pointerdown' ? mocks.canvas! : window).dispatchEvent(event));
  };
  pointer('pointerdown', 10, 0);
  pointer('pointermove', 10, 20);
  expect(onInsert).not.toHaveBeenCalled();
  expect(mocks.extraData.get('route-drag-preview')).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [
        expect.objectContaining({
          geometry: expect.objectContaining({
            type: 'LineString',
            coordinates: [
              annotationWaypoints[0].coordinate,
              [0.01, 0.02],
              annotationWaypoints[1].coordinate,
            ],
          }),
        }),
      ],
    }),
  );
  expect(mocks.extraData.get('route-insertion')).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [
        expect.objectContaining({
          geometry: { type: 'Point', coordinates: [0.01, 0.02] },
        }),
      ],
    }),
  );
  pointer('pointerup', 10, 20);
  expect(onInsert).toHaveBeenCalledExactlyOnceWith([0.01, 0.02], 1);
  expect(mocks.extraData.get('route-drag-preview')).toHaveBeenLastCalledWith({
    type: 'FeatureCollection',
    features: [],
  });
  act(() =>
    mocks.handlers.get('click')?.({ lngLat: { lng: 0.01, lat: 0.02 }, point: { x: 10, y: 20 } }),
  );
  expect(onInsert).toHaveBeenCalledOnce();
  expect(props.onAdd).not.toHaveBeenCalled();
});

it('highlights the hit area and projected insertion point, clearing on leave and read-only changes', () => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  const options = {
    ...props,
    segments: annotationSegments,
    waypoints: annotationWaypoints,
    onInsert: vi.fn(),
  };
  const { rerender } = render(<RouteMap {...options} />);
  act(() => mocks.handlers.get('load')?.());
  mocks.query.mockReturnValue([{}]);
  act(() =>
    mocks.handlers.get('mousemove')?.({ lngLat: { lng: 0.01, lat: 0.001 }, point: { x: 1, y: 1 } }),
  );
  act(() => vi.advanceTimersToNextFrame());
  expect(mocks.paint).toHaveBeenCalledWith('route-hover', 'line-opacity', 0.25);
  expect(mocks.extraData.get('route-insertion')).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [expect.objectContaining({ geometry: { type: 'Point', coordinates: [0.01, 0] } })],
    }),
  );
  fireEvent.mouseLeave(mocks.canvas!);
  expect(mocks.extraData.get('route-insertion')).toHaveBeenLastCalledWith({
    type: 'FeatureCollection',
    features: [],
  });
  act(() =>
    mocks.handlers.get('mousemove')?.({ lngLat: { lng: 0.01, lat: 0 }, point: { x: 1, y: 1 } }),
  );
  rerender(<RouteMap {...options} editable={false} />);
  act(() => vi.advanceTimersToNextFrame());
  expect(mocks.extraData.get('route-insertion')).toHaveBeenLastCalledWith({
    type: 'FeatureCollection',
    features: [],
  });
  expect(mocks.paint).toHaveBeenLastCalledWith('route-hover', 'line-opacity', 0);
});

it('coalesces hover work to the latest pointer and cancels pending work on leave', () => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  render(<RouteMap {...layerOptions} onInsert={vi.fn()} />);
  act(() => mocks.handlers.get('load')?.());
  mocks.query.mockReturnValue([{}]);
  const move = (lng: number) =>
    mocks.handlers.get('mousemove')?.({ lngLat: { lng, lat: 0 }, point: { x: lng, y: 0 } });
  act(() => {
    move(0.002);
    move(0.01);
  });
  expect(mocks.query).not.toHaveBeenCalled();
  act(() => vi.advanceTimersToNextFrame());
  expect(mocks.query).toHaveBeenCalledExactlyOnceWith({ x: 0.01, y: 0 }, { layers: ['route-hit'] });
  act(() => move(0.008));
  fireEvent.mouseLeave(mocks.canvas!);
  act(() => vi.advanceTimersToNextFrame());
  expect(mocks.query).toHaveBeenCalledOnce();
});

it('adds points directly on mobile without an extra toolbar button and respects readonly mode', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const { rerender } = render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')?.());
  expect(screen.queryByRole('button', { name: 'Add points on map' })).not.toBeInTheDocument();
  const click = () => mocks.handlers.get('click')?.({ lngLat: { lng: 1, lat: 2 } });
  act(click);
  expect(props.onAdd).toHaveBeenCalledOnce();
  rerender(<RouteMap {...props} editable={false} />);
  act(click);
  expect(props.onAdd).toHaveBeenCalledOnce();
});

it('renders isolated direct, inactive alternative and elevation geometry without camera jumps', () => {
  const alternatives = [
    annotationSegments,
    [
      [
        [10, 0],
        [10.02, 0],
      ],
    ] as [number, number][][],
  ];
  const options = {
    ...props,
    segments: annotationSegments,
    directSegments: annotationSegments,
    alternativeSegments: alternatives,
    selectedAlternativeIndex: 0,
    elevationCoordinate: [0.01, 0] as [number, number],
    routeStale: true,
  };
  const { rerender } = render(<RouteMap {...options} />);
  act(() => mocks.handlers.get('load')?.());
  expect(mocks.extraData.get('route-direct')).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [
        expect.objectContaining({
          geometry: { type: 'LineString', coordinates: annotationSegments[0] },
        }),
      ],
    }),
  );
  expect(mocks.extraData.get('route-alternatives')).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [
        expect.objectContaining({
          geometry: { type: 'LineString', coordinates: alternatives[1][0] },
        }),
      ],
    }),
  );
  expect(mocks.extraData.get('route-elevation')).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [expect.objectContaining({ geometry: { type: 'Point', coordinates: [0.01, 0] } })],
    }),
  );
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-opacity', 0.4);
  mocks.query.mockImplementation((...args: unknown[]) => {
    const options = args[1] as { layers: string[] };
    return options.layers[0] === 'route-alternatives-line' ? [{}] : [];
  });
  act(() =>
    mocks.handlers.get('click')?.({ lngLat: { lng: 10.01, lat: 0 }, point: { x: 1, y: 1 } }),
  );
  expect(props.onAdd).not.toHaveBeenCalled();
  rerender(<RouteMap {...options} routeStale={false} />);
  expect(screen.queryByText('Elevation location')).not.toBeInTheDocument();
  expect(document.querySelector('.map-annotation-status')).not.toBeInTheDocument();
  expect(mocks.extraData.get('route-elevation')).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [expect.objectContaining({ geometry: { type: 'Point', coordinates: [0.01, 0] } })],
    }),
  );
  rerender(<RouteMap {...options} elevationCoordinate={null} routeStale={false} />);
  expect(mocks.extraData.get('route-elevation')).toHaveBeenLastCalledWith({
    type: 'FeatureCollection',
    features: [],
  });
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-opacity', 1);
  expect(mocks.fly).not.toHaveBeenCalled();
  expect(mocks.fit).not.toHaveBeenCalled();
});

it('preserves comparison colors and disconnected segments across style changes', () => {
  const layers = [
    { segments: annotationSegments, color: '#2563eb' },
    {
      segments: [
        [
          [10, 0],
          [10.02, 0],
        ],
        [
          [12, 0],
          [12.01, 0],
        ],
      ] as [number, number][][],
      color: '#c2410c',
      dashed: true,
    },
  ];
  const options = {
    ...props,
    editable: false,
    segments: layers.flatMap((layer) => layer.segments),
    comparisonLayers: layers,
    comparisonMode: true,
    fitToken: 1,
  };
  const { rerender } = render(<RouteMap {...options} />);
  expect(screen.queryByTestId('global-map-loader')).not.toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'Map style' })).not.toBeInTheDocument();
  act(() => mocks.handlers.get('load')?.());
  const expected = {
    type: 'FeatureCollection',
    features: layers.flatMap((layer) =>
      layer.segments.map((coordinates) => ({
        type: 'Feature',
        properties: { color: layer.color, direct: layer.dashed ?? false },
        geometry: { type: 'LineString', coordinates },
      })),
    ),
  };
  expect(mocks.extraData.get('route-comparison')).toHaveBeenLastCalledWith(expected);
  expect(mocks.paint).toHaveBeenCalledWith('route-line', 'line-opacity', 0);
  expect(mocks.paint).toHaveBeenCalledWith('route-directions', 'text-opacity', 0);
  expect(mocks.fit).toHaveBeenCalledTimes(1);
  act(() => mocks.handlers.get('style.load')?.());
  expect(mocks.extraData.get('route-comparison')).toHaveBeenLastCalledWith(expected);
  rerender(<RouteMap {...options} comparisonLayers={[]} />);
  expect(mocks.extraData.get('route-comparison')).toHaveBeenLastCalledWith({
    type: 'FeatureCollection',
    features: [],
  });
  expect(props.onAdd).not.toHaveBeenCalled();
});

it.each([false, true])('hides editing tools in comparison (compact: %s)', async (compact) => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: compact && query === '(max-width: 700px)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const user = userEvent.setup();
  render(
    <RouteMap
      {...props}
      editable={false}
      comparisonMode
      segments={annotationSegments}
      onToggleManualDrawing={vi.fn()}
      onUndo={vi.fn()}
      canUndo
    />,
  );
  act(() => mocks.handlers.get('load')?.());
  expect(screen.queryByRole('button', { name: 'Manual drawing' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'More map tools' }));
  expect(screen.queryByRole('button', { name: 'Manual drawing' })).not.toBeInTheDocument();
  if (compact) expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled();
});

it.each([
  { collapsed: false, bounds: [420, 600], top: 65, left: 468 },
  { collapsed: true, bounds: [340, 54], top: 90, left: 65 },
])(
  'fits comparison geometry around the floating controls at tablet width (collapsed: $collapsed)',
  ({ collapsed, bounds: [width, height], top, left }) => {
    vi.stubGlobal('innerWidth', 900);
    const { container } = render(
      <div className="comparison-screen">
        <div className={collapsed ? 'panel-collapsed' : undefined}>
          <aside className="comparison-screen-panel" />
          <RouteMap
            {...props}
            editable={false}
            comparisonMode
            segments={annotationSegments}
            fitToken={1}
          />
        </div>
      </div>,
    );
    vi.spyOn(
      container.querySelector<HTMLElement>('.map-canvas')!,
      'getBoundingClientRect',
    ).mockReturnValue(new DOMRect(0, 0, 900, 800));
    vi.spyOn(
      container.querySelector<HTMLElement>('.comparison-screen-panel')!,
      'getBoundingClientRect',
    ).mockReturnValue(new DOMRect(24, 24, width, height));
    const fitOptions = expect.objectContaining({ padding: { top, bottom: 65, left, right: 65 } });
    act(() => mocks.handlers.get('load')?.());
    expect(mocks.fit).toHaveBeenLastCalledWith(expect.anything(), fitOptions);
    fireEvent.click(screen.getByRole('button', { name: 'Fit route' }));
    expect(mocks.fit).toHaveBeenLastCalledWith(expect.anything(), fitOptions);
  },
);

it('highlights climbs without moving the map and clears stale highlights', () => {
  const options = { ...props, segments: annotationSegments, highlightSegments: annotationSegments };
  const { rerender } = render(<RouteMap {...options} />);
  act(() => mocks.handlers.get('load')?.());
  expect(mocks.extraData.get('route-highlight')).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [
        expect.objectContaining({
          geometry: { type: 'LineString', coordinates: annotationSegments[0] },
        }),
      ],
    }),
  );
  act(() => mocks.handlers.get('style.load')?.());
  expect(mocks.extraData.get('route-highlight')).toHaveBeenLastCalledWith(
    expect.objectContaining({ features: [expect.anything()] }),
  );
  rerender(<RouteMap {...options} routeStale />);
  expect(mocks.extraData.get('route-highlight')).toHaveBeenLastCalledWith({
    type: 'FeatureCollection',
    features: [],
  });
  expect(mocks.fit).not.toHaveBeenCalled();
  expect(mocks.fly).not.toHaveBeenCalled();
});

it('installs a metric scale and updates the north indicator on rotation', () => {
  render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')?.());
  expect(mocks.scale).toHaveBeenCalledWith({ unit: 'metric' });
  const button = screen.getByRole('button', { name: 'Reset north' });
  mocks.bearing = 65;
  act(() => mocks.handlers.get('rotate')?.());
  expect(button.querySelector('.map-compass-needle')).toHaveStyle({
    transform: 'rotate(-65deg)',
  });
  expect(button.querySelector('.map-compass-label')).toHaveTextContent('N');
  expect(button.querySelector('.map-compass')).not.toHaveAttribute('style');
  expect(button.querySelector('.map-compass')).toHaveAttribute('aria-hidden', 'true');
  fireEvent.click(button);
  expect(mocks.ease).toHaveBeenCalledWith(expect.objectContaining({ bearing: 0 }));
});

it.each([
  [1, 'Location permission was denied. Enable location access in your browser settings.'],
  [2, 'Your position is unavailable. Enter coordinates or click the map instead.'],
  [3, 'Location request timed out. Try again.'],
])(
  'reports distinct geolocation failure %s without requesting it automatically',
  (code, message) => {
    const getCurrentPosition = vi.fn((_success: PositionCallback, failure: PositionErrorCallback) =>
      failure({ code } as GeolocationPositionError),
    );
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });
    render(<RouteMap {...props} />);
    act(() => mocks.handlers.get('load')?.());
    expect(getCurrentPosition).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(props.onError).toHaveBeenCalledWith(message);
    expect(screen.getByRole('button', { name: 'Use my location' })).toBeEnabled();
  },
);

it('fits reported accuracy bounds and reports precision rather than forcing zoom 14', () => {
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (success: PositionCallback) =>
        success({ coords: { longitude: 13, latitude: 49, accuracy: 2000 } } as GeolocationPosition),
    },
  });
  render(<RouteMap {...props} />);
  act(() => mocks.handlers.get('load')?.());
  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }));
  expect(mocks.fit).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ maxZoom: 16 }),
  );
  expect(screen.getByText('Location accuracy: ±2,000 m')).toHaveClass('sr-only');
  expect(screen.getByRole('button', { name: 'Use my location' })).toHaveAccessibleDescription(
    'Location accuracy: ±2,000 m',
  );
  expect(document.querySelector('.map-annotation-status')).not.toBeInTheDocument();
  expect(mocks.fly).not.toHaveBeenCalled();
});

it('recomputes distance annotations on zoom without joining disconnected geometry', () => {
  const segments: [number, number][][] = [
    [
      [0, 0],
      [0.2, 0],
    ],
    [
      [10, 0],
      [10.2, 0],
    ],
  ];
  render(<RouteMap {...props} segments={segments} />);
  act(() => mocks.handlers.get('load')?.());
  const source = mocks.extraData.get('route-annotations')!;
  const initialCount = source.mock.lastCall![0].features.length;
  mocks.zoom = 14;
  act(() => mocks.handlers.get('zoomend')?.());
  expect(source.mock.lastCall![0].features.length).toBeGreaterThan(initialCount);
  expect(mocks.data.mock.lastCall![0].features).toHaveLength(2);
  expect(mocks.layer).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'route-direct-line',
      paint: expect.objectContaining({ 'line-dasharray': [2, 2] }),
    }),
  );
  expect(mocks.fit).not.toHaveBeenCalled();
});

it('restores keyboard focus when selected marker styling changes', () => {
  const { rerender } = render(
    <RouteMap {...props} waypoints={annotationWaypoints} selectedWaypointId="a" />,
  );
  act(() => mocks.handlers.get('load')?.());
  const element = mocks.markerOptions.mock.calls[0][0].element as HTMLButtonElement;
  document.body.append(element);
  element.focus();
  const focus = vi.spyOn(HTMLElement.prototype, 'focus');
  rerender(<RouteMap {...props} waypoints={annotationWaypoints} selectedWaypointId="b" />);
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  element.remove();
});

const slopeSegments: [number, number, number][][] = [
  [
    [0, 0, 0],
    [0.01, 0, 100],
  ],
];

it.each([
  ['en', 'light'],
  ['en', 'dark'],
  ['ru', 'light'],
  ['ru', 'dark'],
])(
  'toggles slope coloring and a localized legend with keyboard access (%s, %s)',
  async (language, theme) => {
    await i18n.changeLanguage(language);
    mocks.theme = theme;
    const before = structuredClone(slopeSegments);
    const user = userEvent.setup();
    render(<RouteMap {...props} segments={slopeSegments} slopeElevationSource="gpx" />);
    const trigger = screen.getByRole('button', { name: i18n.t('More map tools') });
    await user.click(trigger);
    const toggle = screen.getByRole('button', { name: i18n.t('Color route by slope') });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveTextContent(i18n.t('Coloring enabled'));
    expect(toggle.querySelector('.map-slope-switch')).toHaveAttribute('aria-hidden', 'true');
    expect(toggle.querySelector('.map-slope-icon')).toHaveAttribute('aria-hidden', 'true');
    act(() => mocks.handlers.get('load')?.());
    expect(toggle).toBeEnabled();
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveTextContent(i18n.t('Coloring enabled'));
    expect(screen.getByRole('group', { name: i18n.t('Slope legend') })).toBeVisible();
    expect(mocks.extraData.get('route-slope')?.mock.lastCall?.[0].features).toHaveLength(1);
    toggle.focus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(toggle).toHaveTextContent(i18n.t('Coloring disabled'));
    expect(screen.queryByRole('group', { name: i18n.t('Slope legend') })).not.toBeInTheDocument();
    expect(mocks.extraData.get('route-slope')).toHaveBeenLastCalledWith({
      type: 'FeatureCollection',
      features: [],
    });
    toggle.focus();
    await user.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveTextContent(i18n.t('Coloring enabled'));
    expect(toggle).toHaveAttribute('aria-label', i18n.t('Color route by slope'));
    expect(screen.getByRole('group', { name: i18n.t('Slope legend') })).toBeVisible();
    for (const label of ['Downhill', 'Flat', 'Uphill'])
      expect(screen.getByText(i18n.t(label))).toBeInTheDocument();
    const data = mocks.extraData.get('route-slope')?.mock.lastCall?.[0];
    expect(data.features).toHaveLength(1);
    expect(data.features[0].properties.grade).toBeGreaterThan(8);
    expect(data.features[0].geometry.coordinates).toEqual(slopeSegments[0]);
    expect(mocks.layer).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'route-slope-line',
        paint: expect.objectContaining({ 'line-color': expect.arrayContaining(['interpolate']) }),
      }),
      'route-comparison-casing',
    );
    await user.keyboard('{Escape}');
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: i18n.t('Color route by slope') }));
    expect(screen.queryByRole('group', { name: i18n.t('Slope legend') })).not.toBeInTheDocument();
    expect(mocks.extraData.get('route-slope')).toHaveBeenLastCalledWith({
      type: 'FeatureCollection',
      features: [],
    });
    expect(slopeSegments).toEqual(before);
    expect(mocks.options).toHaveBeenCalledOnce();
    expect(mocks.fit).not.toHaveBeenCalled();
    expect(props.onAdd).not.toHaveBeenCalled();
    expect(props.onMove).not.toHaveBeenCalled();
  },
);

it.each([
  {
    segments: [
      [
        [0, 0],
        [0.01, 0],
      ],
    ] as [number, number][][],
    slopeElevationSource: 'gpx' as const,
  },
  {
    segments: [
      [
        [0, 0, 0],
        [0.01, 0],
      ],
    ] as Coordinate[][],
    slopeElevationSource: 'gpx' as const,
  },
  { segments: [[[0, 0, 0]]] as [number, number, number][][], slopeElevationSource: 'gpx' as const },
  { segments: slopeSegments, slopeElevationSource: undefined },
  { segments: slopeSegments, slopeElevationSource: 'gpx' as const, routeStale: true },
])(
  'disables slope coloring without usable current height data ($slopeElevationSource, $routeStale)',
  async (options) => {
    const user = userEvent.setup();
    render(<RouteMap {...props} {...options} />);
    act(() => mocks.handlers.get('load')?.());
    await user.click(screen.getByRole('button', { name: 'More map tools' }));
    expect(screen.getByRole('button', { name: 'Color route by slope' })).toBeDisabled();
    expect(
      screen.getByText('Needs a current route with known GPX or OpenRouteService height sections.'),
    ).toBeVisible();
    expect(mocks.extraData.has('route-slope')).toBe(false);
  },
);

it('keeps the selected slope mode across style changes and clears invalid or stale coloring', async () => {
  const user = userEvent.setup();
  const options = { ...props, segments: slopeSegments, slopeElevationSource: 'gpx' as const };
  const { rerender } = render(<RouteMap {...options} />);
  act(() => mocks.handlers.get('load')?.());
  await user.click(screen.getByRole('button', { name: 'More map tools' }));
  await user.keyboard('{Escape}');
  mocks.setStyle.mockImplementationOnce(() => {
    mocks.sourceInstalled = false;
    mocks.extraData.clear();
  });
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  const downhill: [number, number, number][][] = [
    [
      [0, 0, 100],
      [0.01, 0, 0],
    ],
  ];
  rerender(<RouteMap {...options} segments={downhill} />);
  expect(mocks.extraData.has('route-slope')).toBe(false);
  act(() => mocks.handlers.get('style.load')?.());
  const source = mocks.extraData.get('route-slope')!;
  expect(source.mock.lastCall![0].features[0].properties.grade).toBeLessThan(-8);
  rerender(<RouteMap {...options} routeStale />);
  expect(source).toHaveBeenLastCalledWith({ type: 'FeatureCollection', features: [] });
  rerender(<RouteMap {...options} />);
  expect(source.mock.lastCall![0].features[0].properties.grade).toBeGreaterThan(8);
  rerender(
    <RouteMap
      {...options}
      segments={[
        [
          [0, 0],
          [0.01, 0],
        ],
      ]}
    />,
  );
  expect(source).toHaveBeenLastCalledWith({ type: 'FeatureCollection', features: [] });
  rerender(<RouteMap {...options} />);
  expect(source.mock.lastCall![0].features).toHaveLength(1);
  rerender(<RouteMap {...options} comparisonMode />);
  expect(source).toHaveBeenLastCalledWith({ type: 'FeatureCollection', features: [] });
  await user.click(screen.getByRole('button', { name: 'More map tools' }));
  expect(screen.queryByRole('button', { name: 'Color route by slope' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Show terrain shading' })).toBeEnabled();
  expect(mocks.options).toHaveBeenCalledOnce();
  expect(mocks.fit).not.toHaveBeenCalled();
});

it('colors only known runs in a mixed route while retaining dashed manual geometry', async () => {
  const user = userEvent.setup();
  const segments: Coordinate[][] = [
    [
      [0, 0, 100],
      [0.001, 0, 120],
    ],
    [
      [0.001, 0],
      [0.002, 0],
    ],
    [
      [0.002, 0, 80],
      [0.003, 0, 60],
    ],
  ];
  const before = structuredClone(segments);
  render(
    <RouteMap
      {...props}
      segments={segments}
      directSegments={[segments[1]]}
      slopeElevationSource="openrouteservice"
    />,
  );
  act(() => mocks.handlers.get('load')?.());
  await user.click(screen.getByRole('button', { name: 'More map tools' }));
  const toggle = screen.getByRole('button', { name: 'Color route by slope' });
  expect(toggle).toBeEnabled();
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const colored = mocks.extraData.get('route-slope')?.mock.lastCall?.[0].features;
  expect(
    colored.map(
      (feature: { geometry: { coordinates: Coordinate[] } }) => feature.geometry.coordinates,
    ),
  ).toEqual([segments[0], segments[2]]);
  expect(mocks.extraData.get('route-direct')).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [
        expect.objectContaining({
          geometry: {
            type: 'LineString',
            coordinates: segments[1],
          },
        }),
      ],
    }),
  );
  expect(
    screen.getByText(
      'Only sections with known heights are colored. Missing heights are not estimated.',
    ),
  ).toBeVisible();
  expect(segments).toEqual(before);
  expect(mocks.options).toHaveBeenCalledOnce();
  expect(mocks.fit).not.toHaveBeenCalled();
});

it('labels ORS slopes as estimates while leaving climb highlights above the color layer', async () => {
  const user = userEvent.setup();
  render(
    <RouteMap
      {...props}
      segments={slopeSegments}
      slopeElevationSource="openrouteservice"
      highlightSegments={slopeSegments}
    />,
  );
  act(() => mocks.handlers.get('load')?.());
  await user.click(screen.getByRole('button', { name: 'More map tools' }));
  expect(
    screen.getByText('Elevation: OpenRouteService terrain estimate, not a ground survey.'),
  ).toBeVisible();
  expect(mocks.extraData.get('route-highlight')).toHaveBeenLastCalledWith(
    expect.objectContaining({
      features: [
        expect.objectContaining({
          geometry: { type: 'LineString', coordinates: slopeSegments[0] },
        }),
      ],
    }),
  );
  expect(mocks.data.mock.lastCall![0].features[0].geometry.coordinates).toEqual(slopeSegments[0]);
  expect(mocks.layer).toHaveBeenCalledWith(expect.objectContaining({ id: 'route-directions' }));
});

it('shows flat terrain shading by default under roads and lets the user turn it off', async () => {
  const user = userEvent.setup();
  const segments: [number, number][][] = [
    [
      [0, 0],
      [1, 0],
    ],
  ];
  mocks.styleLayers = [
    { id: 'road', type: 'line' },
    { id: 'place', type: 'symbol' },
  ];
  render(<RouteMap {...props} segments={segments} />);
  act(() => mocks.handlers.get('load')?.());
  expect(mocks.source).toHaveBeenCalledWith(RELIEF_SOURCE_ID, reliefDemSource);
  const hillshade = mocks.layer.mock.calls.find((call) => call[0]?.id === RELIEF_LAYER_ID);
  expect(hillshade?.[0]).toMatchObject({ type: 'hillshade', source: RELIEF_SOURCE_ID });
  expect(hillshade?.[1]).toBe('road');
  await user.click(screen.getByRole('button', { name: 'More map tools' }));
  const toggle = screen.getByRole('button', { name: 'Show terrain shading' });
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(toggle).toHaveTextContent('Shading on');
  expect(
    screen.getByText(
      'Public terrain shading under the roads. Route heights, ascent and the elevation profile stay unchanged.',
    ),
  ).toBeVisible();
  expect(props.onAdd).not.toHaveBeenCalled();
  expect(props.onMove).not.toHaveBeenCalled();
  expect(segments).toEqual([
    [
      [0, 0],
      [1, 0],
    ],
  ]);
  await user.click(toggle);
  expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(toggle).toHaveTextContent('Shading off');
  expect(mocks.removedLayers).toEqual([RELIEF_LAYER_ID]);
  expect(mocks.removedSources).toEqual([RELIEF_SOURCE_ID]);
  expect(mocks.extraData.has(RELIEF_SOURCE_ID)).toBe(false);
  mocks.setStyle.mockImplementationOnce(() => {
    mocks.extraData.delete(RELIEF_SOURCE_ID);
    mocks.reliefInstalled = false;
  });
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  act(() => mocks.handlers.get('style.load')?.());
  expect(mocks.source.mock.calls.filter((call) => call[0] === RELIEF_SOURCE_ID)).toHaveLength(1);
  await user.click(toggle);
  mocks.setStyle.mockImplementationOnce(() => {
    mocks.extraData.delete(RELIEF_SOURCE_ID);
    mocks.reliefInstalled = false;
  });
  fireEvent.click(screen.getByRole('radio', { name: 'Standard' }));
  act(() => mocks.handlers.get('style.load')?.());
  expect(mocks.source.mock.calls.filter((call) => call[0] === RELIEF_SOURCE_ID)).toHaveLength(3);
  act(() => mocks.handlers.get('error')?.({ sourceId: RELIEF_SOURCE_ID }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  act(() => mocks.handlers.get('error')?.());
  expect(await screen.findByRole('alert')).toHaveTextContent('Some map tiles could not load');
});
