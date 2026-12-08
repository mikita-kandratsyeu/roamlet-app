import { validPlaceQuery } from '../../../shared/ai-chat.mjs';
import type { LocatedStop } from '../domain/aiRoutePlan';

export type PlaceSearchResult = { matches: LocatedStop[]; addressFallback: boolean };

export function isLocatedStop(value: unknown): value is LocatedStop {
  if (!value || typeof value !== 'object' || !('label' in value) || !('coordinate' in value))
    return false;
  const { label, coordinate } = value;
  return (
    typeof label === 'string' &&
    Boolean(label.trim()) &&
    label.length <= 200 &&
    Array.isArray(coordinate) &&
    coordinate.length === 2 &&
    coordinate.every(Number.isFinite) &&
    Math.abs(coordinate[0]) <= 180 &&
    Math.abs(coordinate[1]) <= 90
  );
}

export async function searchPlaces(query: string, signal: AbortSignal): Promise<PlaceSearchResult> {
  if (!validPlaceQuery(query)) throw new Error('invalid-data');
  const response = await fetch('/api/place-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Roamlet-Request': '1' },
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    body: JSON.stringify({ query }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(17_000)]),
  });
  const data: unknown = await response.json();
  if (!response.ok) {
    if (
      response.status === 503 &&
      data &&
      typeof data === 'object' &&
      'error' in data &&
      data.error &&
      typeof data.error === 'object' &&
      'code' in data.error &&
      data.error.code === 'places-not-configured'
    )
      throw new Error('places-not-configured');
    throw new Error('places-unavailable');
  }
  if (
    !data ||
    typeof data !== 'object' ||
    !('matches' in data) ||
    !('addressFallback' in data) ||
    typeof data.addressFallback !== 'boolean' ||
    !Array.isArray(data.matches) ||
    data.matches.length > 4 ||
    !data.matches.every(isLocatedStop)
  )
    throw new Error('places-unavailable');
  return { matches: data.matches, addressFallback: data.addressFallback };
}
