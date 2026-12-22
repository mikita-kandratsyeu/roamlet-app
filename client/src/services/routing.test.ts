import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenRouteServiceRoutingService, requestJson } from './routing';
import * as routing from './routing';
import { openRouteServiceProfile } from './openrouteservice';
import { loopWaypoints } from './loops';
import type { Waypoint } from '../domain/types';
const points: Waypoint[] = [
  { id: 'a', name: 'A', coordinate: [11.4, 47.26] },
  { id: 'b', name: 'B', coordinate: [11.41, 47.27] },
];
const response = (
  coordinates = [
    [11.4, 47.26, 600],
    [11.405, 47.265, 625],
    [11.41, 47.27, 610],
  ],
) => ({
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates },
      properties: { summary: { distance: 1234, duration: 420 } },
    },
  ],
});
function mockJson(data: unknown, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(
    async () =>
      new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
describe('OpenRouteServiceRoutingService', () => {
  it('reports missing server configuration without fabricating geometry', async () => {
    const fetcher = mockJson({ error: { code: 'ROUTING_NOT_CONFIGURED' } }, 503);
    await expect(
      new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling'),
    ).rejects.toThrow('ORS_API_KEY on the server');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('reports provider quota exhaustion without retrying loop candidates', async () => {
    const fetcher = mockJson({ error: { code: 'UPSTREAM_RATE_LIMITED' } }, 503);
    await expect(
      new OpenRouteServiceRoutingService().calculateAlternatives(points[0], 'cycling', 20000),
    ).rejects.toThrow('quota');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('reports server-side timeouts without waiting for the browser timeout', async () => {
    const fetcher = mockJson({ error: { code: 'UPSTREAM_TIMEOUT' } }, 504);
    await expect(
      new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling'),
    ).rejects.toThrow('took too long');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it.each(['network', 'timeout'] as const)(
    'preserves the %s cause without exposing its message',
    async (failure) => {
      vi.useFakeTimers();
      const cause =
        failure === 'network'
          ? new TypeError('Internal network details')
          : new DOMException('Internal abort details', 'AbortError');
      vi.spyOn(globalThis, 'fetch').mockImplementation((_url, options) => {
        if (failure === 'network') return Promise.reject(cause);
        return new Promise((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => reject(cause), { once: true });
        });
      });
      const pending = requestJson(
        '/openrouteservice/v2/directions/cycling-regular/geojson',
        {},
      ).catch((error: unknown) => error);
      if (failure === 'timeout') await vi.advanceTimersByTimeAsync(25_000);
      expect(await pending).toMatchObject({
        message:
          failure === 'network'
            ? 'Cannot reach the service. Check your internet connection and provider URL.'
            : 'The service took too long to respond. Please try again.',
        cause,
      });
    },
  );
  it('reports bounded-response errors without fabricating route geometry', async () => {
    mockJson({ error: { code: 'UPSTREAM_RESPONSE_TOO_LARGE' } }, 502);
    await expect(
      new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling'),
    ).rejects.toThrow('unavailable');
  });
  it('calls the same-origin proxy without browser credentials or a provider key', async () => {
    const fetcher = mockJson(response());
    await new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling');
    expect(fetcher.mock.calls[0][0]).toBe('/api/route');
    expect(fetcher.mock.calls[0][1]?.credentials).toBe('same-origin');
    expect(fetcher.mock.calls[0][1]?.headers).toEqual({
      Accept: 'application/geo+json',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).profile).toBe('cycling-regular');
    await expect(requestJson('https://external.invalid/', {})).rejects.toThrow(
      'Unsupported OpenRouteService endpoint',
    );
  });
  it('routes the gravel selection through the ORS mountain-biking profile', async () => {
    const fetcher = mockJson(response());
    await new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling', undefined, {
      cyclingProfile: 'cycling-gravel',
    });
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).profile).toBe('cycling-mountain');
  });
  it('uses cycling geometry distance, provider time and confirmed provider heights', async () => {
    const fetcher = mockJson(response());
    const result = await new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling');
    expect(fetcher.mock.calls[0][1]?.method).toBe('POST');
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      profile: 'cycling-regular',
      coordinates: points.map((point) => point.coordinate),
      instructions: false,
      elevation: true,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.segments[0]).toEqual([
      [11.4, 47.26, 600],
      [11.405, 47.265, 625],
      [11.41, 47.27, 610],
    ]);
    expect(result.stats.distance).toBeGreaterThan(1300);
    expect(result.stats.duration).toBe(420);
    expect(result.stats.ascent).toBe(25);
    expect(result.stats.descent).toBe(15);
    expect(result.elevationSource).toBe('openrouteservice');
  });
  it('routes hiking with foot-hiking, not a cycling fallback', async () => {
    const fetcher = mockJson(response());
    const result = await new OpenRouteServiceRoutingService().calculateRoute(points, 'hiking');
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).profile).toBe('foot-hiking');
    expect(result.surfaceBreakdown).toBeUndefined();
  });
  it('uses each alternative’s surface ranges and measures edges rather than counting points', async () => {
    const data = response([
      [0, 0],
      [1, 0],
      [3, 0],
      [4, 0],
      [5, 0],
      [6, 0],
    ]);
    const first = {
      ...data.features[0],
      properties: {
        ...data.features[0].properties,
        extras: {
          surface: {
            values: [
              [0, 1, 3],
              [1, 2, 10],
              [3, 4, 99],
              [4, 5, 0],
            ],
          },
        },
      },
    };
    mockJson({
      ...data,
      features: [
        first,
        {
          ...first,
          properties: { ...first.properties, extras: { surface: { values: [[0, 5, 4]] } } },
        },
      ],
    });
    const [one, two] = await new OpenRouteServiceRoutingService().calculatePointAlternatives(
      points,
      'cycling',
    );
    expect(one.surfaceBreakdown?.[3]).toBeCloseTo(one.stats.distance / 6);
    expect(one.surfaceBreakdown?.[10]).toBeCloseTo(one.stats.distance / 3);
    expect(one.surfaceBreakdown?.[0]).toBeCloseTo(one.stats.distance / 2);
    expect(one.surfaceBreakdown?.[99]).toBeUndefined();
    expect(two.surfaceBreakdown).toEqual({ 0: 0, 4: two.stats.distance });
  });
  it.each([
    undefined,
    { values: null },
    { values: [[0, 1, '3']] },
    {
      values: [
        [0, 2, 3],
        [1, 2, 4],
      ],
    },
    { values: [[0, 3, 3]] },
  ])(
    'keeps the route and reports unknown coverage for absent or malformed surface: %j',
    async (surface) => {
      const data = response();
      const feature = data.features[0];
      mockJson({
        ...data,
        features: [
          {
            ...feature,
            properties: {
              ...feature.properties,
              extras: { surface },
            },
          },
        ],
      });
      const result = await new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling');
      expect(result.segments).toEqual([feature.geometry.coordinates]);
      expect(result.surfaceBreakdown).toEqual({ 0: result.stats.distance });
    },
  );
  it('returns unavailable elevation instead of invented heights', async () => {
    mockJson(
      response([
        [11.4, 47.26],
        [11.41, 47.27],
      ]),
    );
    const result = await new OpenRouteServiceRoutingService().calculateRoute(points, 'hiking');
    expect(result.stats.ascent).toBeUndefined();
  });
  it('caches exact requests but not waypoint changes', async () => {
    const fetcher = mockJson(response());
    const provider = new OpenRouteServiceRoutingService();
    const first = await provider.calculateRoute(points, 'cycling');
    first.segments[0][0][0] = 0;
    const second = await provider.calculateRoute(points, 'cycling');
    expect(second.segments[0][0][0]).toBe(11.4);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await provider.calculateRoute([...points].reverse(), 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('shares identical in-flight requests and returns independent geometry', async () => {
    let finish!: (value: Response) => void;
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const provider = new OpenRouteServiceRoutingService();
    const first = provider.calculateRoute(points, 'cycling');
    const second = provider.calculateRoute(
      points.map((point) => ({ ...point, name: 'Renamed' })),
      'cycling',
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    finish(Response.json(response()));
    const [one, two] = await Promise.all([first, second]);
    one.segments[0][0][0] = 0;
    expect(two.segments[0][0][0]).toBe(11.4);
    await provider.calculateRoute(points, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('cancels one subscriber without aborting a shared request', async () => {
    let finish!: (value: Response) => void;
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const provider = new OpenRouteServiceRoutingService();
    const controller = new AbortController();
    const cancelled = provider.calculateRoute(points, 'cycling', controller.signal);
    const rejected = expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
    const remaining = provider.calculateRoute(points, 'cycling');
    controller.abort();
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
    finish(Response.json(response()));
    await rejected;
    await expect(remaining).resolves.toMatchObject({ stats: { duration: 420 } });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('aborts when all subscribers cancel and does not reuse an abandoned late result', async () => {
    const finishes: ((value: Response) => void)[] = [];
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          finishes.push(resolve);
        }),
    );
    const provider = new OpenRouteServiceRoutingService();
    const one = new AbortController();
    const two = new AbortController();
    const first = provider
      .calculateRoute(points, 'cycling', one.signal)
      .catch((error: unknown) => error);
    const second = provider
      .calculateRoute(points, 'cycling', two.signal)
      .catch((error: unknown) => error);
    one.abort();
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
    two.abort();
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(await first).toMatchObject({ name: 'AbortError' });
    expect(await second).toMatchObject({ name: 'AbortError' });
    const retry = provider.calculateRoute(points, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(2);
    finishes[0](Response.json(response()));
    finishes[1](Response.json(response()));
    await expect(retry).resolves.toMatchObject({ stats: { duration: 420 } });
    await provider.calculateRoute(points, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('shares a failure but allows retry without caching the error', async () => {
    let finish!: (value: Response) => void;
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const provider = new OpenRouteServiceRoutingService();
    const first = provider.calculateRoute(points, 'cycling').catch((error: unknown) => error);
    const second = provider.calculateRoute(points, 'cycling').catch((error: unknown) => error);
    expect(fetcher).toHaveBeenCalledTimes(1);
    finish(Response.json({ error: { code: 'UPSTREAM_RATE_LIMITED' } }, { status: 503 }));
    expect(await first).toMatchObject({ message: expect.stringContaining('quota') });
    expect(await second).toMatchObject({ message: expect.stringContaining('quota') });
    const retry = provider.calculateRoute(points, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(2);
    finish(Response.json(response()));
    await expect(retry).resolves.toMatchObject({ stats: { duration: 420 } });
  });
  it('keeps distinct routing profiles, options and alternatives separate in flight', async () => {
    const finishes: ((value: Response) => void)[] = [];
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          finishes.push(resolve);
        }),
    );
    const provider = new OpenRouteServiceRoutingService();
    const requests = [
      provider.calculateRoute(points, 'cycling'),
      provider.calculateRoute(points, 'hiking'),
      provider.calculateRoute(points, 'cycling', undefined, { avoidFerries: true }),
      provider.calculatePointAlternatives(points, 'cycling'),
    ];
    expect(fetcher).toHaveBeenCalledTimes(4);
    for (const finish of finishes) finish(Response.json(response()));
    await Promise.all(requests);
  });
  it('does not cache geometry exceeding the serialized memory budget', async () => {
    const coordinates = Array.from({ length: 120_000 }, () => [
      11.40000012345, 47.26000012345, 600,
    ]);
    const fetcher = mockJson(response(coordinates));
    const provider = new OpenRouteServiceRoutingService();
    await provider.calculateRoute(points, 'cycling');
    await provider.calculateRoute(points, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('retains recently used cache entries while respecting the five-minute expiry', async () => {
    vi.useFakeTimers();
    const fetcher = mockJson(response());
    const provider = new OpenRouteServiceRoutingService();
    const stops = (index: number): Waypoint[] => [
      points[0],
      { ...points[1], coordinate: [11.41 + index / 1000, 47.27] },
    ];
    for (let index = 0; index < 50; index++) await provider.calculateRoute(stops(index), 'cycling');
    await provider.calculateRoute(stops(0), 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(50);
    await provider.calculateRoute(stops(50), 'cycling');
    await provider.calculateRoute(stops(0), 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(51);
    await provider.calculateRoute(stops(1), 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(52);
    await vi.advanceTimersByTimeAsync(300_000);
    await provider.calculateRoute(stops(0), 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(53);
  });
  it.each([401, 403, 429, 503, 400, 422])('reports service failure %s', async (status) => {
    mockJson({}, status);
    await expect(
      new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling'),
    ).rejects.toThrow(
      status === 429 ? 'quota' : status === 401 || status === 403 ? 'rejected' : 'unavailable',
    );
  });
  it.each(['cycling-regular', 'cycling-road', 'cycling-mountain', 'foot-hiking'] as const)(
    'forwards all 50 route points for %s in one request',
    async (profile) => {
      const fetcher = mockJson(response());
      const stops = Array.from({ length: 50 }, (_, index): Waypoint => ({
        id: String(index),
        name: '',
        coordinate: [11.4 + index / 10000, 47.26],
      }));
      await new OpenRouteServiceRoutingService().calculateRoute(
        stops,
        profile === 'foot-hiking' ? 'hiking' : 'cycling',
        undefined,
        profile === 'foot-hiking' ? undefined : { cyclingProfile: profile },
      );
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({
        profile,
        coordinates: stops.map((point) => point.coordinate),
      });
    },
  );
  it('reuses the cached 50-point window when the 51st stop is appended', async () => {
    const fetcher = mockJson(response());
    const provider = new OpenRouteServiceRoutingService();
    const stops = Array.from({ length: 51 }, (_, index): Waypoint => ({
      id: String(index),
      name: '',
      coordinate: [11.4 + index / 10000, 47.26],
    }));
    await provider.calculateRoute(stops.slice(0, 50), 'cycling');
    await provider.calculateRoute(stops, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).coordinates).toEqual([
      stops[49].coordinate,
      stops[50].coordinate,
    ]);
    await provider.calculateRoute(stops, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('requests only the new pair when another stop is appended to an open window', async () => {
    const fetcher = mockJson(response());
    const provider = new OpenRouteServiceRoutingService();
    const stops = Array.from({ length: 52 }, (_, index): Waypoint => ({
      id: String(index),
      name: '',
      coordinate: [11.4 + index / 10000, 47.26],
    }));
    await provider.calculateRoute(stops.slice(0, 51), 'cycling');
    const calls = fetcher.mock.calls.length;
    await provider.calculateRoute(stops, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(calls + 1);
    expect(JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body)).coordinates).toEqual([
      stops[50].coordinate,
      stops[51].coordinate,
    ]);
  });
  it('reuses the later window when a stop is inserted in an earlier one', async () => {
    const fetcher = mockJson(response());
    const provider = new OpenRouteServiceRoutingService();
    const stops = Array.from({ length: 100 }, (_, index): Waypoint => ({
      id: String(index),
      name: '',
      coordinate: [11.4 + index / 10000, 47.26],
    }));
    await provider.calculateRoute(stops, 'cycling');
    const calls = fetcher.mock.calls.length;
    const inserted: Waypoint[] = [
      ...stops.slice(0, 10),
      { id: 'new', name: '', coordinate: [11.5, 47.5] },
      ...stops.slice(10),
    ];
    await provider.calculateRoute(inserted, 'cycling');
    const prefix = new Set(inserted.slice(0, 51).map((point) => JSON.stringify(point.coordinate)));
    const added = fetcher.mock.calls.slice(calls);
    expect(added.length).toBeGreaterThan(0);
    for (const [, init] of added) {
      const coordinates = JSON.parse(String(init?.body)).coordinates as number[][];
      expect(coordinates.length).toBeLessThanOrEqual(50);
      expect(coordinates.every((point) => prefix.has(JSON.stringify(point)))).toBe(true);
    }
  });
  it('extends the cache lifetime when a route is reused', async () => {
    vi.useFakeTimers();
    const fetcher = mockJson(response());
    const provider = new OpenRouteServiceRoutingService();
    await provider.calculateRoute(points, 'cycling');
    await vi.advanceTimersByTimeAsync(240_000);
    await provider.calculateRoute(points, 'cycling');
    await vi.advanceTimersByTimeAsync(240_000);
    await provider.calculateRoute(points, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(300_000);
    await provider.calculateRoute(points, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('splits a cold route of 51 stops into two requests of at most 50 coordinates', async () => {
    const fetcher = mockJson(response());
    const stops = Array.from({ length: 51 }, (_, index): Waypoint => ({
      id: String(index),
      name: '',
      coordinate: [11.4 + index / 10000, 47.26],
    }));
    await new OpenRouteServiceRoutingService().calculateRoute(stops, 'cycling');
    const lengths = fetcher.mock.calls.map(
      ([, init]) => JSON.parse(String(init?.body)).coordinates.length as number,
    );
    expect(lengths).toEqual([50, 2]);
    expect(lengths.every((length) => length <= 50)).toBe(true);
  });
  it('refetches every window when the cycling profile changes', async () => {
    const fetcher = mockJson(response());
    const provider = new OpenRouteServiceRoutingService();
    const stops = Array.from({ length: 51 }, (_, index): Waypoint => ({
      id: String(index),
      name: '',
      coordinate: [11.4 + index / 10000, 47.26],
    }));
    await provider.calculateRoute(stops, 'cycling', undefined, { cyclingProfile: 'cycling-road' });
    await provider.calculateRoute(stops, 'cycling', undefined, {
      cyclingProfile: 'cycling-mountain',
    });
    expect(fetcher).toHaveBeenCalledTimes(4);
    for (const call of fetcher.mock.calls.slice(2)) {
      expect(JSON.parse(String(call[1]?.body)).profile).toBe('cycling-mountain');
    }
  });
  it('does not request a later window after the second window is cancelled', async () => {
    let calls = 0;
    let releaseSecond!: (value: Response) => void;
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      ++calls === 2
        ? new Promise((resolve) => {
            releaseSecond = resolve;
          })
        : Promise.resolve(Response.json(response())),
    );
    const stops = Array.from({ length: 100 }, (_, index): Waypoint => ({
      id: String(index),
      name: '',
      coordinate: [11.4 + index / 10000, 47.26],
    }));
    const provider = new OpenRouteServiceRoutingService();
    const controller = new AbortController();
    const pending = provider.calculateRoute(stops, 'cycling', controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    controller.abort();
    await rejected;
    expect(fetcher).toHaveBeenCalledTimes(2);
    await provider.calculateRoute(stops, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(4);
    releaseSecond(Response.json(response()));
    await provider.calculateRoute(stops, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
  it('rejects 201 automatic points before fetching and validates geometry', async () => {
    const provider = new OpenRouteServiceRoutingService();
    const fetcher = mockJson(
      response([
        [999, 47],
        [11, 47],
      ]),
    );
    await expect(provider.calculateRoute([], 'cycling')).rejects.toThrow('2 and 200');
    await expect(provider.calculateRoute(Array(201).fill(points[0]), 'cycling')).rejects.toThrow(
      '2 and 200',
    );
    expect(fetcher).not.toHaveBeenCalled();
    await expect(provider.calculateRoute(points, 'cycling')).rejects.toThrow(
      'invalid route geometry',
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('generates routed loops through intermediate points and deduplicates results', async () => {
    const fetcher = mockJson(
      response([
        [11.4, 47.26, 600],
        [11.42, 47.28, 700],
        [11.4, 47.26, 600],
      ]),
    );
    const result = await new OpenRouteServiceRoutingService().calculateAlternatives(
      points[0],
      'hiking',
      20000,
    );
    expect(result).toHaveLength(1);
    expect(result[0].segments[0]).toEqual([
      [11.4, 47.26, 600],
      [11.42, 47.28, 700],
      [11.4, 47.26, 600],
    ]);
    expect(result[0].stats.ascent).toBe(100);
    expect(result[0].stats.descent).toBe(100);
    expect(result[0].elevationSource).toBe('openrouteservice');
    expect(fetcher.mock.calls.length).toBeLessThanOrEqual(6);
    expect(fetcher.mock.calls.every(([url]) => url === '/api/route')).toBe(true);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body.coordinates).toHaveLength(4);
    expect(body.coordinates[0]).toEqual(body.coordinates.at(-1));
    expect(body).not.toHaveProperty('options');
    expect(fetcher.mock.calls[0][1]?.body).not.toEqual(fetcher.mock.calls.at(-1)![1]?.body);
  });
  it('stops early when routed length matches the target without elevation requests', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, options) => {
      const { coordinates } = JSON.parse(String(options?.body));
      return new Response(JSON.stringify(response(coordinates)), {
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const results = await new OpenRouteServiceRoutingService().calculateAlternatives(
      points[0],
      'cycling',
      20000,
    );
    expect(results).toHaveLength(2);
    expect(fetcher).toHaveBeenCalledTimes(2);
    for (const result of results) {
      expect(result.stats.distance).toBeCloseTo(20000, 0);
      expect(result.stats.duration).toBe(420);
      expect(result.stats.ascent).toBeUndefined();
      expect(result.stats.descent).toBeUndefined();
      expect(result.segments[0].every((point) => point.length === 2)).toBe(true);
    }
  });
  it('returns the closest orientation first', async () => {
    let calls = 0;
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      calls++;
      return Response.json(
        response(
          loopWaypoints(
            points[0].coordinate,
            (calls === 1 ? 22000 : 19000) / 3,
            calls === 1 ? 30 : 210,
          ),
        ),
      );
    });
    const results = await new OpenRouteServiceRoutingService().calculateAlternatives(
      points[0],
      'cycling',
      20000,
    );
    expect(results.map((result) => Math.round(result.stats.distance))).toEqual([19000, 22000]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('returns the best partial result at 45 seconds and aborts the pending request', async () => {
    vi.useFakeTimers();
    const signals: (AbortSignal | null | undefined)[] = [];
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, options) => {
      signals.push(options?.signal);
      const call = signals.length;
      return new Promise((resolve, reject) => {
        options?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Cancelled', 'AbortError')),
          { once: true },
        );
        if (call <= 2)
          setTimeout(
            () =>
              resolve(
                call === 1
                  ? Response.json(response(loopWaypoints(points[0].coordinate, 10000 / 3, 30)))
                  : Response.json({ error: { code: 2009 } }, { status: 404 }),
              ),
            20000,
          );
      });
    });
    const pending = new OpenRouteServiceRoutingService().calculateAlternatives(
      points[0],
      'cycling',
      20000,
    );
    await vi.advanceTimersByTimeAsync(44999);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(signals[2]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const results = await pending;
    expect(results).toHaveLength(1);
    expect(results[0].stats.distance).toBeCloseTo(10000, 0);
    expect(signals[2]?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('reports the total timeout without results and allows a fresh search', async () => {
    vi.useFakeTimers();
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            setTimeout(
              () => resolve(Response.json({ error: { code: 2009 } }, { status: 404 })),
              20000,
            );
          }),
      )
      .mockImplementation(
        (_url, options) =>
          new Promise((_resolve, reject) => {
            options?.signal?.addEventListener(
              'abort',
              () => reject(new DOMException('Cancelled', 'AbortError')),
              { once: true },
            );
          }),
      );
    const provider = new OpenRouteServiceRoutingService();
    const pending = provider.calculateAlternatives(points[0], 'cycling', 20000);
    const assertion = expect(pending).rejects.toThrow('45-second limit');
    await vi.advanceTimersByTimeAsync(45000);
    await assertion;
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher.mockImplementation(async (_url, options) => {
      const { coordinates } = JSON.parse(String(options?.body));
      return Response.json(response(coordinates));
    });
    await expect(provider.calculateAlternatives(points[0], 'cycling', 20000)).resolves.toHaveLength(
      2,
    );
    expect(vi.getTimerCount()).toBe(0);
  });
  it('discards partial results on user cancellation even if fetch ignores abort', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    let finishLate: ((value: Response) => void) | undefined;
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json(response(loopWaypoints(points[0].coordinate, 10000 / 3, 30))),
      )
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            finishLate = resolve;
          }),
      );
    const pending = new OpenRouteServiceRoutingService().calculateAlternatives(
      points[0],
      'cycling',
      20000,
      controller.signal,
    );
    const assertion = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
    controller.abort();
    await assertion;
    finishLate?.(Response.json(response(loopWaypoints(points[0].coordinate, 20000 / 3, 30))));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('stops after the bounded search and rejects a nonclosed loop', async () => {
    const fetcher = mockJson(response());
    const provider = new OpenRouteServiceRoutingService();
    await expect(provider.calculateAlternatives(points[0], 'cycling', 500)).rejects.toThrow(
      '2 and 100',
    );
    await expect(provider.calculateAlternatives(points[0], 'cycling', 20000)).rejects.toThrow(
      'closed loop',
    );
    expect(fetcher).toHaveBeenCalledTimes(6);
  });
  it('retries NoRoute candidates but not quota failures', async () => {
    const fetcher = mockJson({ error: { code: 2009, message: 'Route not found' } }, 404);
    await expect(
      new OpenRouteServiceRoutingService().calculateAlternatives(points[0], 'cycling', 20000),
    ).rejects.toThrow('closed loop');
    expect(fetcher).toHaveBeenCalledTimes(6);
    fetcher.mockRestore();
    const quota = mockJson({}, 429);
    await expect(
      new OpenRouteServiceRoutingService().calculateAlternatives(points[0], 'cycling', 20000),
    ).rejects.toThrow('quota');
    expect(quota).toHaveBeenCalledTimes(1);
  });
  it('respects cancellation', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling', controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    await expect(
      new OpenRouteServiceRoutingService().calculateAlternatives(
        points[0],
        'cycling',
        20000,
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('cancels an in-flight request', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    const controller = new AbortController();
    const promise = new OpenRouteServiceRoutingService().calculateRoute(
      points,
      'cycling',
      controller.signal,
    );
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('times out without returning fabricated geometry', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(globalThis, 'fetch').mockImplementation(
        (_url, options) =>
          new Promise((_resolve, reject) => {
            options?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            );
          }),
      );
      const promise = new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling');
      const assertion = expect(promise).rejects.toThrow('took too long');
      await vi.advanceTimersByTimeAsync(25_000);
      await assertion;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
  it('reports a network failure without falling back to a line', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network'));
    await expect(
      requestJson('/openrouteservice/v2/directions/cycling-regular/geojson', {}),
    ).rejects.toThrow('internet connection');
  });
  it('does not expose an address search helper', () => {
    expect(routing).not.toHaveProperty('searchPlaces');
  });
  it('checks configured status separately from provider health and preserves cancellation', async () => {
    const fetcher = mockJson({ available: true });
    expect(await routing.checkRoutingConfiguration()).toEqual({
      available: true,
      diagnostics: expect.objectContaining({ status: 200, outcome: 'available' }),
    });
    expect(fetcher.mock.calls[0][0]).toBe('/api/routing-config');
    expect(fetcher.mock.calls[0][1]?.cache).toBe('no-store');
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ available: false })));
    expect(await routing.checkRoutingConfiguration()).toEqual({
      available: false,
      diagnostics: expect.objectContaining({ status: 200, outcome: 'not-configured' }),
    });
    const controller = new AbortController();
    controller.abort();
    await expect(routing.checkRoutingConfiguration(controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    await expect(
      new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling', controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('distinguishes missing server configuration from a network failure', async () => {
    const fetcher = mockJson({ error: { code: 'ROUTING_NOT_CONFIGURED' } }, 503);
    expect(await routing.checkRoutingConfiguration()).toEqual({
      available: false,
      diagnostics: expect.objectContaining({ status: 503, outcome: 'not-configured' }),
    });
    fetcher.mockRejectedValueOnce(new TypeError('Network unavailable'));
    await expect(routing.checkRoutingConfiguration()).rejects.toMatchObject({
      message: 'Routing configuration could not be checked.',
    });
  });
  it('preserves a valid proxy request ID and status in sanitized routing diagnostics', async () => {
    const requestId = '54a6f7d7-97b5-42d2-95dd-2fcb49726e31';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { error: { code: 'UPSTREAM_RATE_LIMITED', message: 'Do not expose raw errors.' } },
        { status: 503, headers: { 'X-Request-Id': requestId } },
      ),
    );
    let caught: unknown;
    try {
      await new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling');
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({
      message: expect.stringContaining('quota'),
      diagnostics: { requestId, status: 503, outcome: 'limited' },
    });
    expect((caught as Error).message).not.toContain('Do not expose raw errors');
  });
  it('validates request IDs before exposing them to client diagnostics', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { error: { code: 'UPSTREAM_RATE_LIMITED' } },
        { status: 503, headers: { 'X-Request-Id': 'secret injected content' } },
      ),
    );
    let caught: unknown;
    try {
      await new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling');
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({ diagnostics: { status: 503, outcome: 'limited' } });
    expect(routing.routingDiagnostics(caught)).not.toHaveProperty('requestId');
  });
  it.each([{}, { available: 'true' }, null])(
    'rejects invalid server availability %s',
    async (data) => {
      mockJson(data);
      await expect(routing.checkRoutingConfiguration()).rejects.toThrow('could not be checked');
    },
  );
  it('does not depend on a browser API key for routing or its cache', async () => {
    const fetcher = mockJson(response());
    const provider = new OpenRouteServiceRoutingService();
    await provider.calculateRoute(points, 'cycling');
    await provider.calculateRoute(points, 'cycling');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.headers).not.toHaveProperty('Authorization');
  });
  it.each([2009, 2010])('retries ORS route/snap error %s', async (code) => {
    const fetcher = mockJson({ error: { code } }, 404);
    await expect(
      new OpenRouteServiceRoutingService().calculateAlternatives(points[0], 'cycling', 20000),
    ).rejects.toThrow('closed loop');
    expect(fetcher).toHaveBeenCalledTimes(6);
  });
  it.each([2003, 2004, 2011])('does not retry invalid or oversized requests %s', async (code) => {
    const fetcher = mockJson({ error: { code } }, 400);
    await expect(
      new OpenRouteServiceRoutingService().calculateAlternatives(points[0], 'cycling', 20000),
    ).rejects.toThrow(code === 2004 ? 'service limits' : 'unavailable');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it.each([
    {},
    { type: 'FeatureCollection', features: null },
    { type: 'FeatureCollection', features: [{}] },
  ])('rejects malformed GeoJSON responses', async (data) => {
    mockJson(data);
    await expect(
      new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling'),
    ).rejects.toThrow('invalid response');
  });
  it.each([-1, Infinity, '420'])('rejects invalid provider durations %s', async (duration) => {
    const data = response();
    Object.assign(data.features[0].properties.summary, { duration });
    mockJson(data);
    await expect(
      new OpenRouteServiceRoutingService().calculateRoute(points, 'cycling'),
    ).rejects.toThrow('invalid route statistics');
  });
  it('posts longitude/latitude only and keeps all intermediate points', async () => {
    const fetcher = mockJson(response());
    const waypoints: Waypoint[] = [
      { ...points[0], coordinate: [11.4, 47.26, 600] },
      { id: 'via', name: 'Via', coordinate: [11.405, 47.265] },
      points[1],
    ];
    await new OpenRouteServiceRoutingService().calculateRoute(waypoints, 'cycling');
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).coordinates).toEqual([
      [11.4, 47.26],
      [11.405, 47.265],
      [11.41, 47.27],
    ]);
  });
  it.each([
    '/geocode/search?text=Innsbruck',
    '/elevation/line',
    '/openrouteservice/v2/directions/driving-car/geojson',
    '/openrouteservice/v2/directions/cycling-regular/json',
    '/openrouteservice/v2/directions/cycling-regular/../../geocode/search',
    '//external.invalid/openrouteservice/v2/directions/cycling-regular/geojson',
    'https://external.invalid/openrouteservice/v2/directions/cycling-regular/geojson',
    '/openrouteservice/v2/directions/cycling-regular/geojson?api_key=test',
    '/openrouteservice/v2/directions/cycling-regular/geojson#fragment',
  ])('rejects unsupported endpoint %s without making a request', async (path) => {
    const fetcher = mockJson({});
    expect(() => openRouteServiceProfile(path)).toThrow('Unsupported OpenRouteService endpoint');
    await expect(requestJson(path, {})).rejects.toThrow('Unsupported OpenRouteService endpoint');
    expect(fetcher).not.toHaveBeenCalled();
  });
});
