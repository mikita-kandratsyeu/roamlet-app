import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ExportRouteMap } from './ExportRouteMap';

const mocks = vi.hoisted(() => ({
  options: vi.fn(),
  source: vi.fn(),
  layer: vi.fn(),
  fit: vi.fn(),
  remove: vi.fn(),
  control: vi.fn(),
  fail: false,
  handlers: new Map<string, Array<() => void>>(),
  sources: new Map<string, unknown>(),
}));
vi.mock('maplibre-gl', () => ({
  Map: class {
    container: HTMLElement;
    constructor(options: unknown) {
      mocks.options(options);
      if (mocks.fail) throw new Error('WebGL unavailable');
      this.container = (options as { container: HTMLElement }).container;
      Object.defineProperty(this.container, 'clientWidth', { configurable: true, value: 600 });
      Object.defineProperty(this.container, 'clientHeight', { configurable: true, value: 300 });
    }
    getCanvas() {
      return document.createElement('canvas');
    }
    getContainer() {
      return this.container;
    }
    unproject() {
      return { distanceTo: () => 1000 };
    }
    addControl = mocks.control;
    fitBounds = mocks.fit;
    addSource(id: string, data: unknown) {
      mocks.source(id, data);
      mocks.sources.set(id, data);
    }
    addLayer = mocks.layer;
    remove = mocks.remove;
    on(event: string, handler: () => void) {
      const list = mocks.handlers.get(event) ?? [];
      list.push(handler);
      mocks.handlers.set(event, list);
    }
  },
  AttributionControl: class {},
  LngLatBounds: class {
    points: number[][] = [];
    extend(point: number[]) {
      this.points.push(point);
      return this;
    }
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.handlers.clear();
  mocks.sources.clear();
  mocks.fail = false;
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,');
});

function emit(event: string) {
  for (const handler of mocks.handlers.get(event) ?? []) handler();
}
afterEach(cleanup);

it('renders an outline fallback while the Light basemap is loading', () => {
  const { container } = render(
    <ExportRouteMap
      segments={[
        [
          [11, 47],
          [12, 48],
        ],
      ]}
    />,
  );
  expect(screen.getByRole('img', { name: 'Route outline' })).toBeVisible();
  expect(container.querySelector('.export-route-map--outline')).toBeFalsy();
  expect(mocks.options).toHaveBeenCalled();
});

it('fits the complete exported track and preserves gaps between segments', () => {
  const segments = [
    [
      [11, 47],
      [12, 48],
    ],
    [],
    [
      [13, 49],
      [14, 50],
    ],
  ] as [number, number][][];
  const { container, unmount } = render(<ExportRouteMap segments={segments} />);
  expect(screen.getByRole('figure', { name: 'Route map preview' })).toBeVisible();
  expect(container.querySelectorAll('polyline')).toHaveLength(3);
  expect(mocks.options).toHaveBeenCalledWith(
    expect.objectContaining({
      interactive: false,
      style: 'https://tiles.openfreemap.org/styles/bright',
    }),
  );
  expect(mocks.fit).toHaveBeenCalledWith(expect.objectContaining({ points: segments.flat() }), {
    padding: 24,
    maxZoom: 15,
    duration: 0,
  });
  act(() => emit('load'));
  const data = mocks.sources.get('export-route') as {
    data: { features: Array<{ geometry: { coordinates: unknown } }> };
  };
  expect(data.data.features.map((feature) => feature.geometry.coordinates)).toEqual([
    segments[0],
    segments[2],
  ]);
  expect(mocks.control).not.toHaveBeenCalled();
  act(() => emit('idle'));
  expect(container.querySelector('.export-route-map-canvas')).toHaveClass('is-ready');
  expect(screen.queryByRole('img', { name: 'Route outline' })).not.toBeInTheDocument();
  unmount();
  expect(mocks.remove).toHaveBeenCalledTimes(2);
});

it('numbers the saved route points and labels north and the map scale', () => {
  const { container } = render(
    <ExportRouteMap
      segments={[
        [
          [11, 47],
          [11.5, 47.5],
          [12, 48],
        ],
      ]}
      waypoints={[
        [11, 47],
        [11.5, 47.5],
        [12, 48],
      ]}
      showMapScale
    />,
  );
  expect(container.querySelectorAll('.export-route-map-waypoint text')).toHaveLength(3);
  expect(container.querySelector('.export-route-map-waypoint text')).toHaveTextContent('1');
  expect(screen.getByRole('img', { name: 'North is up' })).toBeVisible();
  expect(screen.getAllByRole('img', { name: /^Map scale:/ })).toHaveLength(1);
  expect(screen.getByRole('img', { name: /^Map scale:/ })).toBeVisible();
  act(() => emit('load'));
  const waypointSource = mocks.sources.get('export-waypoints') as {
    data: { features: Array<{ properties: { number: string } }> };
  };
  expect(waypointSource.data.features.map((feature) => feature.properties.number)).toEqual([
    '1',
    '2',
    '3',
  ]);
  const circleLayer = mocks.layer.mock.calls.find(
    ([layer]) => layer.id === 'export-waypoint-circles',
  )?.[0];
  expect(circleLayer.paint['circle-color']).toEqual([
    'case',
    ['get', 'start'],
    '#ffffff',
    '#111111',
  ]);
});

it('keeps an outline when WebGL or the basemap is unavailable', () => {
  mocks.fail = true;
  const { container } = render(
    <ExportRouteMap
      segments={[
        [
          [11, 47],
          [12, 48],
        ],
      ]}
      variant="basemap"
    />,
  );
  expect(screen.getByRole('img', { name: 'Route outline' })).toBeVisible();
  expect(container.querySelector('.export-route-map-canvas')).not.toHaveClass('is-ready');
});

it('returns to the outline after a map error and releases the map only once', () => {
  const { unmount } = render(
    <ExportRouteMap
      segments={[
        [
          [11, 47],
          [12, 48],
        ],
      ]}
      variant="basemap"
    />,
  );
  act(() => {
    emit('load');
    emit('idle');
  });
  act(() => emit('error'));
  expect(screen.getByRole('img', { name: 'Route outline' })).toBeVisible();
  act(() => emit('idle'));
  expect(screen.getByRole('img', { name: 'Route outline' })).toBeVisible();
  unmount();
  expect(mocks.remove).toHaveBeenCalledTimes(2);
});

it('shows a single-point route without invalid SVG coordinates', () => {
  const { container } = render(<ExportRouteMap segments={[[], [[11, 47]]]} />);
  expect(container.querySelector('.export-route-map-endpoint')).toHaveAttribute('cx', '300');
  expect(container.querySelector('.export-route-map-endpoint')).toHaveAttribute('cy', '150');
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
});

it('uses the short arc for routes across the date line', () => {
  render(
    <ExportRouteMap
      segments={[
        [
          [179.9, 47],
          [-179.9, 47],
        ],
      ]}
      variant="basemap"
    />,
  );
  act(() => emit('load'));
  const data = mocks.sources.get('export-route') as {
    data: { features: Array<{ geometry: { coordinates: unknown } }> };
  };
  expect(data.data.features[0].geometry.coordinates).toEqual([
    [179.9, 47],
    [180.1, 47],
  ]);
});

it('omits the preview for an empty track', () => {
  const { container } = render(<ExportRouteMap segments={[[]]} />);
  expect(container).toBeEmptyDOMElement();
  expect(mocks.options).not.toHaveBeenCalled();
});
