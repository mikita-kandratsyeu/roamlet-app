import type {
  Activity,
  Coordinate,
  RoutingProvider,
  RoutingResult,
  RoutingOptions,
  SurfaceBreakdown,
  Waypoint,
} from '../domain/types';
import { manualRoute, MANUAL_STOP_LIMIT } from '../domain/manualRoute';
import {
  AUTOMATIC_POINT_LIMIT,
  automaticPointCount,
  automaticRoutingWindows,
  validLegMode,
  waypointLegMode,
  waypointRuns,
} from '../domain/waypointLegs';
import {
  normalizeRoutingOptions,
  orsRoutingOptions,
  routingProfile,
} from '../domain/routingOptions';
import { calculateStats } from '../domain/stats';
import { measureRouteSurface } from '../domain/routeSurface';
import { coordinateDistance, loopWaypoints, rankLoopCandidates } from './loops';
import { openRouteServiceProfile } from './openrouteservice';

export const profiles: Record<Activity, string> = {
  cycling: 'cycling-regular',
  hiking: 'foot-hiking',
};

class NoRouteError extends Error {
  constructor(
    message: string,
    readonly diagnostics?: RoutingDiagnostics,
  ) {
    super(message);
  }
}
export interface RoutingDiagnostics {
  requestId?: string;
  status?: number;
  outcome?: 'available' | 'unavailable' | 'limited' | 'not-configured';
}

export class RoutingRequestError extends Error {
  constructor(
    message: string,
    readonly diagnostics: RoutingDiagnostics,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export function routingDiagnostics(error: unknown): RoutingDiagnostics | undefined {
  if (error instanceof RoutingRequestError || error instanceof NoRouteError)
    return error.diagnostics;
  return undefined;
}

function responseDiagnostics(
  response: Response,
  outcome: RoutingDiagnostics['outcome'] = response.status === 429
    ? 'limited'
    : response.status >= 200 && response.status < 300
      ? 'available'
      : 'unavailable',
): RoutingDiagnostics {
  const requestId = response.headers.get('X-Request-Id');
  return {
    ...(requestId &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)
      ? { requestId }
      : {}),
    status: response.status,
    outcome,
  };
}

export async function checkRoutingConfiguration(signal?: AbortSignal): Promise<{
  available: boolean;
  diagnostics: RoutingDiagnostics;
}> {
  if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, 8_000);
  try {
    const response = await fetch('/api/routing-config', {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    });
    const diagnostics = responseDiagnostics(response);
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      const error = body && typeof body === 'object' && 'error' in body ? body.error : undefined;
      if (error && typeof error === 'object' && 'code' in error) {
        if (error.code === 'ROUTING_NOT_CONFIGURED')
          return {
            available: false,
            diagnostics: { ...diagnostics, outcome: 'not-configured' },
          };
      }
      throw new RoutingRequestError('Routing configuration could not be checked.', diagnostics);
    }
    let data: unknown;
    try {
      data = await response.json();
    } catch (error) {
      throw new RoutingRequestError('Routing configuration could not be checked.', diagnostics, {
        cause: error,
      });
    }
    if (
      !data ||
      typeof data !== 'object' ||
      !('available' in data) ||
      typeof data.available !== 'boolean'
    )
      throw new RoutingRequestError('Routing configuration could not be checked.', diagnostics);
    return {
      available: data.available,
      diagnostics: {
        ...diagnostics,
        outcome: data.available ? 'available' : 'not-configured',
      },
    };
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
    if (controller.signal.aborted)
      throw new RoutingRequestError(
        'Routing configuration could not be checked.',
        {
          outcome: 'unavailable',
        },
        { cause: error },
      );
    if (error instanceof RoutingRequestError) throw error;
    throw new RoutingRequestError(
      'Routing configuration could not be checked.',
      { outcome: 'unavailable' },
      { cause: error },
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('The service returned an invalid response.');
  return value as Record<string, unknown>;
};
export function validCoordinate(value: unknown): value is Coordinate {
  return (
    Array.isArray(value) &&
    (value.length === 2 || value.length === 3) &&
    Array.from(value).every((v) => typeof v === 'number' && Number.isFinite(v)) &&
    Math.abs(value[0]) <= 180 &&
    Math.abs(value[1]) <= 90
  );
}
export async function requestJson(
  url: string,
  options: RequestInit,
  signal?: AbortSignal,
): Promise<unknown> {
  const profile = openRouteServiceProfile(url);
  const body = { ...JSON.parse(String(options.body ?? '{}')), profile };
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch('/api/route', {
      method: 'POST',
      body: JSON.stringify(body),
      credentials: 'same-origin',
      headers: {
        Accept: 'application/geo+json',
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
    });
    const diagnostics = responseDiagnostics(response);
    if (!response.ok) {
      if (response.status === 401 || response.status === 403)
        throw new RoutingRequestError(
          'The routing request was rejected. Reload the app and try again.',
          diagnostics,
        );
      if (response.status === 429)
        throw new RoutingRequestError(
          'Routing quota reached. Wait a moment or check your provider account limits.',
          diagnostics,
        );
    }
    if (response.status === 504)
      throw new RoutingRequestError(
        'The service took too long to respond. Please try again.',
        diagnostics,
      );
    const data: unknown = await response.json().catch(() => {
      throw new RoutingRequestError(
        response.ok
          ? 'The service returned an invalid response.'
          : 'The routing service is unavailable. Try again later; your saved routes are safe.',
        diagnostics,
      );
    });
    const error = data && typeof data === 'object' && 'error' in data ? data.error : undefined;
    if (error && typeof error === 'object' && 'code' in error) {
      if (error.code === 'UPSTREAM_RATE_LIMITED')
        throw new RoutingRequestError(
          'Routing quota reached. Wait a moment or check your provider account limits.',
          { ...diagnostics, outcome: 'limited' },
        );
      if (error.code === 'ROUTING_NOT_CONFIGURED')
        throw new RoutingRequestError(
          'Configure ORS_API_KEY on the server. GPX and saved routes remain available.',
          { ...diagnostics, outcome: 'not-configured' },
        );
      if (error.code === 2009 || error.code === 2010)
        throw new NoRouteError('No route was returned. Try a different location.', {
          ...diagnostics,
          outcome: 'available',
        });
      if (error.code === 2004)
        throw new RoutingRequestError(
          'The routing request exceeds the service limits. Try fewer points or a shorter route.',
          { ...diagnostics, outcome: 'limited' },
        );
    }
    if (!response.ok || error)
      throw new RoutingRequestError(
        'The routing service is unavailable. Try again later; your saved routes are safe.',
        diagnostics,
      );
    return data;
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
    if (controller.signal.aborted)
      throw new RoutingRequestError(
        'The service took too long to respond. Please try again.',
        {},
        { cause: error },
      );
    if (error instanceof RoutingRequestError || error instanceof NoRouteError) throw error;
    if (error instanceof TypeError)
      throw new Error(
        'Cannot reach the service. Check your internet connection and provider URL.',
        {
          cause: error,
        },
      );
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

const ROUTING_CACHE_TTL = 300_000;
const ROUTING_CACHE_ENTRIES = 50;
const ROUTING_CACHE_BYTES = 8 * 1024 * 1024;
interface PendingRouteRequest {
  controller: AbortController;
  promise: Promise<RoutingResult[]>;
  consumers: number;
  settled: boolean;
}
export class OpenRouteServiceRoutingService implements RoutingProvider {
  private cache = new Map<string, { time: number; results: RoutingResult[]; bytes: number }>();
  private cacheBytes = 0;
  private pending = new Map<string, PendingRouteRequest>();
  private removeCached(key: string) {
    const entry = this.cache.get(key);
    if (entry) this.cacheBytes -= entry.bytes;
    this.cache.delete(key);
  }
  /** A hit stays newest and keeps a fresh five-minute lifetime. */
  private readCached(key: string): RoutingResult[] | undefined {
    const cached = this.cache.get(key);
    if (!cached) return undefined;
    if (Date.now() - cached.time >= ROUTING_CACHE_TTL) {
      this.removeCached(key);
      return undefined;
    }
    cached.time = Date.now();
    this.cache.delete(key);
    this.cache.set(key, cached);
    return structuredClone(cached.results);
  }
  private matchingSpans(coordinates: Coordinate[], activity: Activity, options?: RoutingOptions) {
    const profile = routingProfile(activity, options);
    const expectedOptions = orsRoutingOptions(options);
    const spans: { key: string; start: number; end: number }[] = [];
    for (const [key, entry] of this.cache) {
      if (Date.now() - entry.time >= ROUTING_CACHE_TTL || !entry.results[0]) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(key);
      } catch {
        continue;
      }
      if (!Array.isArray(parsed) || parsed.length !== 2 || parsed[0] !== profile) continue;
      const body = parsed[1];
      if (!body || typeof body !== 'object') continue;
      const record = body as {
        coordinates?: unknown;
        options?: unknown;
        alternative_routes?: unknown;
      };
      if (record.alternative_routes || !Array.isArray(record.coordinates)) continue;
      const optionsMatch = expectedOptions
        ? JSON.stringify(record.options) === JSON.stringify(expectedOptions)
        : record.options === undefined;
      if (!optionsMatch) continue;
      const needle = record.coordinates as Coordinate[];
      if (needle.length < 2 || needle.length > coordinates.length) continue;
      for (let start = 0; start <= coordinates.length - needle.length; start++) {
        const matches = needle.every(
          (point, offset) =>
            point[0] === coordinates[start + offset][0] &&
            point[1] === coordinates[start + offset][1],
        );
        if (matches) spans.push({ key, start, end: start + needle.length - 1 });
      }
    }
    return spans;
  }
  private cacheResults(key: string, results: RoutingResult[]) {
    for (const [cachedKey, entry] of this.cache) {
      if (Date.now() - entry.time >= ROUTING_CACHE_TTL) this.removeCached(cachedKey);
    }
    // Bound serialized UTF-16 data as well as entry count; large routes need not be cached.
    const bytes = 2 * (key.length + JSON.stringify(results).length);
    if (bytes > ROUTING_CACHE_BYTES) return;
    this.removeCached(key);
    while (
      this.cache.size >= ROUTING_CACHE_ENTRIES ||
      this.cacheBytes + bytes > ROUTING_CACHE_BYTES
    ) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.removeCached(oldest);
    }
    this.cache.set(key, { time: Date.now(), results, bytes });
    this.cacheBytes += bytes;
  }
  private subscribe(
    key: string,
    pending: PendingRouteRequest,
    signal?: AbortSignal,
  ): Promise<RoutingResult[]> {
    pending.consumers++;
    return new Promise((resolve, reject) => {
      let active = true;
      const release = () => {
        active = false;
        signal?.removeEventListener('abort', cancel);
        pending.consumers--;
        if (!pending.consumers && !pending.settled) {
          if (this.pending.get(key) === pending) this.pending.delete(key);
          pending.controller.abort();
        }
      };
      const cancel = () => {
        if (!active) return;
        release();
        reject(new DOMException('Request cancelled', 'AbortError'));
      };
      signal?.addEventListener('abort', cancel, { once: true });
      pending.promise.then(
        (results) => {
          if (!active) return;
          release();
          resolve(structuredClone(results));
        },
        (error: unknown) => {
          if (!active) return;
          release();
          reject(error);
        },
      );
      if (signal?.aborted) cancel();
    });
  }
  private async requestRoutes(
    coordinates: Coordinate[],
    activity: Activity,
    signal?: AbortSignal,
    options: RoutingOptions = {},
    alternatives = false,
  ): Promise<RoutingResult[]> {
    if (!coordinates.every(validCoordinate))
      throw new Error('Route locations must contain valid longitude and latitude.');
    const profile = routingProfile(activity, options);
    const locations = coordinates.map((coordinate) => coordinate.slice(0, 2));
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
    const body = {
      coordinates: locations,
      instructions: false,
      elevation: true,
      ...(orsRoutingOptions(options) ? { options: orsRoutingOptions(options) } : {}),
      ...(alternatives
        ? { alternative_routes: { target_count: 2, weight_factor: 1.4, share_factor: 0.6 } }
        : {}),
    };
    const cacheKey = JSON.stringify([profile, body]);
    const cached = this.readCached(cacheKey);
    if (cached) return cached;
    let pending = this.pending.get(cacheKey);
    if (!pending) {
      const controller = new AbortController();
      const entry: PendingRouteRequest = {
        controller,
        consumers: 0,
        settled: false,
        promise: this.fetchRoutes(profile, body, activity, controller.signal, alternatives),
      };
      entry.promise = entry.promise
        .then((results) => {
          if (controller.signal.aborted) throw new DOMException('Request cancelled', 'AbortError');
          this.cacheResults(cacheKey, results);
          return results;
        })
        .finally(() => {
          entry.settled = true;
          if (this.pending.get(cacheKey) === entry) this.pending.delete(cacheKey);
        });
      this.pending.set(cacheKey, entry);
      pending = entry;
    }
    return this.subscribe(cacheKey, pending, signal);
  }
  private async fetchRoutes(
    profile: string,
    body: object,
    activity: Activity,
    signal: AbortSignal,
    alternatives: boolean,
  ): Promise<RoutingResult[]> {
    const data = object(
      await requestJson(
        `/openrouteservice/v2/directions/${profile}/geojson`,
        { method: 'POST', body: JSON.stringify(body) },
        signal,
      ),
    );
    if (data.type !== 'FeatureCollection' || !Array.isArray(data.features))
      throw new Error('The service returned an invalid response.');
    if (!data.features.length)
      throw new NoRouteError('No route was returned. Try a different location.');
    const results: RoutingResult[] = (
      alternatives ? data.features.slice(0, 2) : data.features.slice(0, 1)
    ).map((feature) => {
      const route = object(feature);
      if (route.type !== 'Feature') throw new Error('The service returned an invalid response.');
      const geometry = object(route.geometry);
      if (
        geometry.type !== 'LineString' ||
        !Array.isArray(geometry.coordinates) ||
        geometry.coordinates.length < 2 ||
        !geometry.coordinates.every(validCoordinate)
      )
        throw new Error('The service returned invalid route geometry.');
      const properties = object(route.properties);
      const summary = object(properties.summary);
      if (
        typeof summary.duration !== 'number' ||
        !Number.isFinite(summary.duration) ||
        summary.duration < 0 ||
        typeof summary.distance !== 'number' ||
        !Number.isFinite(summary.distance) ||
        summary.distance < 0
      )
        throw new Error('The service returned invalid route statistics.');
      const segments: Coordinate[][] = [
        geometry.coordinates.map((point) => [...point] as Coordinate),
      ];
      const stats = calculateStats(segments, activity);
      stats.duration = summary.duration;
      const surfaceBreakdown =
        activity === 'cycling'
          ? measureRouteSurface(segments[0], properties.extras, stats.distance)
          : undefined;
      return {
        segments,
        stats,
        ...(stats.ascent !== undefined ? { elevationSource: 'openrouteservice' as const } : {}),
        ...(surfaceBreakdown ? { surfaceBreakdown } : {}),
      };
    });
    if (signal.aborted) throw new DOMException('Request cancelled', 'AbortError');
    return results;
  }
  private async calculate(
    coordinates: Coordinate[],
    activity: Activity,
    signal?: AbortSignal,
    options?: RoutingOptions,
  ): Promise<RoutingResult> {
    return (await this.requestRoutes(coordinates, activity, signal, options))[0];
  }
  async calculateRoute(
    waypoints: Waypoint[],
    activity: Activity,
    signal?: AbortSignal,
    options?: RoutingOptions,
  ): Promise<RoutingResult> {
    normalizeRoutingOptions(options);
    routingProfile(activity, options);
    if (waypoints.length < 2 || automaticPointCount(waypoints) > AUTOMATIC_POINT_LIMIT)
      throw new Error('Choose between 2 and 200 route points.');
    if (waypoints.length > MANUAL_STOP_LIMIT)
      throw new Error('Choose between 2 and 2,000 points for a manual route.');
    if (
      !waypoints.every((point) => validCoordinate(point.coordinate) && validLegMode(point.legMode))
    )
      throw new Error('Route locations must contain valid longitude and latitude.');
    const segments: Coordinate[][] = [];
    const directSegments: Coordinate[][] = [];
    let duration = 0;
    let hasOrsElevation = false;
    let hasSurfaceBreakdown = false;
    const surfaceBreakdown: SurfaceBreakdown = { 0: 0 };
    const absorb = (result: RoutingResult, direct: boolean) => {
      segments.push(...result.segments);
      if (direct) directSegments.push(...result.segments);
      else hasOrsElevation ||= result.elevationSource === 'openrouteservice';
      duration += result.stats.duration;
      if (result.surfaceBreakdown) {
        hasSurfaceBreakdown = true;
        for (const [key, metres] of Object.entries(result.surfaceBreakdown)) {
          const code = Number(key);
          surfaceBreakdown[code] = (surfaceBreakdown[code] ?? 0) + metres;
        }
      } else {
        surfaceBreakdown[0] += result.stats.distance;
      }
    };
    for (const run of waypointRuns(waypoints)) {
      if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
      if (run.mode === 'direct') {
        absorb(manualRoute(run.waypoints, activity), true);
        continue;
      }
      const coordinates = run.waypoints.map((point) => point.coordinate);
      let index = 0;
      const spans = this.matchingSpans(coordinates, activity, options);
      while (index < coordinates.length - 1) {
        if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
        const reused = spans
          .filter((span) => span.start === index)
          .sort((left, right) => right.end - left.end)
          .map((span) => ({ end: span.end, result: this.readCached(span.key)?.[0] }))
          .find((span) => span.result);
        if (reused?.result) {
          absorb(reused.result, false);
          index = reused.end;
          continue;
        }
        const nextStart = spans
          .filter((span) => span.start > index)
          .reduce<number | undefined>(
            (soonest, span) =>
              soonest === undefined || span.start < soonest ? span.start : soonest,
            undefined,
          );
        const end = nextStart ?? coordinates.length - 1;
        const gap = coordinates.slice(index, end + 1).map((coordinate) => ({
          id: '',
          name: '',
          coordinate,
        }));
        for (const routingWindow of automaticRoutingWindows(gap)) {
          if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
          absorb(
            await this.calculate(
              routingWindow.map((point) => point.coordinate),
              activity,
              signal,
              options,
            ),
            false,
          );
        }
        index = end;
      }
    }
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
    const stats = calculateStats(segments, activity);
    stats.duration = duration;
    return {
      segments,
      stats,
      ...(directSegments.length ? { directSegments } : {}),
      ...(hasOrsElevation ? { elevationSource: 'openrouteservice' as const } : {}),
      ...(hasSurfaceBreakdown ? { surfaceBreakdown } : {}),
    };
  }
  async calculatePointAlternatives(
    waypoints: Waypoint[],
    activity: Activity,
    signal?: AbortSignal,
    options?: RoutingOptions,
  ): Promise<RoutingResult[]> {
    if (waypoints.length !== 2 || waypointLegMode(waypoints[0]) !== 'automatic')
      throw new Error('Alternatives require exactly two automatic route points.');
    if (!waypoints.every((point) => validLegMode(point.legMode)))
      throw new Error('Invalid routing options.');
    return this.requestRoutes(
      waypoints.map((point) => point.coordinate),
      activity,
      signal,
      options,
      true,
    );
  }
  async calculateAlternatives(
    start: Waypoint,
    activity: Activity,
    distance: number,
    signal?: AbortSignal,
    options?: RoutingOptions,
  ) {
    normalizeRoutingOptions(options);
    routingProfile(activity, options);
    if (!Number.isFinite(distance) || distance < 2000 || distance > 100000)
      throw new Error('Choose a loop distance between 2 and 100 km.');
    if (!validCoordinate(start.coordinate))
      throw new Error('Route locations must contain valid longitude and latitude.');
    if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
    const controller = new AbortController();
    const bestByBearing = new Map<number, RoutingResult>();
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancel = () => {};
    const stopped = new Promise<void>((resolve, reject) => {
      cancel = () => {
        controller.abort();
        reject(new DOMException('Request cancelled', 'AbortError'));
      };
      signal?.addEventListener('abort', cancel, { once: true });
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
        resolve();
      }, 45_000);
    });
    const search = async () => {
      // Keep the existing loop search bounded to six routed candidates.
      for (const bearing of [30, 210]) {
        let radius = distance / 3;
        for (let attempt = 0; attempt < 3; attempt++) {
          if (controller.signal.aborted) return;
          let candidate: RoutingResult;
          try {
            candidate = await this.calculate(
              loopWaypoints(start.coordinate, radius, bearing + attempt * 10),
              activity,
              controller.signal,
              options,
            );
          } catch (error) {
            if (controller.signal.aborted) return;
            if (!(error instanceof NoRouteError)) throw error;
            radius *= 0.7;
            continue;
          }
          if (controller.signal.aborted) return;
          const points = candidate.segments[0];
          if (coordinateDistance(points[0], points[points.length - 1]) > 100) continue;
          if (candidate.stats.distance <= 0) continue;
          const best = bestByBearing.get(bearing);
          if (
            !best ||
            Math.abs(candidate.stats.distance - distance) < Math.abs(best.stats.distance - distance)
          )
            bestByBearing.set(bearing, candidate);
          const ratio = distance / candidate.stats.distance;
          if (Math.abs(ratio - 1) < 0.15) break;
          radius *= Math.max(0.5, Math.min(1.5, ratio));
        }
      }
    };
    try {
      await Promise.race([search(), stopped]);
      if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
      const results = rankLoopCandidates([...bestByBearing.values()], distance);
      if (!results.length) {
        throw new Error(
          timedOut
            ? 'Round-trip search reached the 45-second limit. Try a shorter distance or another starting point.'
            : 'The service did not return a closed loop. Try a different start location.',
        );
      }
      return results;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      controller.abort();
    }
  }
}
export const routingProvider: RoutingProvider = new OpenRouteServiceRoutingService();
