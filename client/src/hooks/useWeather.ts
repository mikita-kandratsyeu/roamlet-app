import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import i18n from '../i18n';
import type { Coordinate } from '../domain/types';
import { validDepartureLocal } from '../domain/schedule';
import {
  readWeatherCache,
  writeWeatherCache,
  weatherLocationKey,
  WEATHER_FRESH_MS,
  type WeatherForecast,
} from '../domain/weather';
import { requestWeatherForecasts } from '../services/weather';

export interface CachedForecast {
  location: string;
  forecast: WeatherForecast;
}

type WeatherState = {
  key: string;
  status: 'idle' | 'loading' | 'success' | 'error';
  forecasts: CachedForecast[];
  error: 'offline' | 'request' | null;
  cached: boolean;
  signal?: AbortSignal;
};

function uniqueCoordinates(coordinates: Coordinate[]): Coordinate[] {
  const seen = new Set<string>();
  return coordinates.filter((coordinate) => {
    const key = weatherLocationKey(coordinate);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function cachedForecasts(coordinates: Coordinate[]): CachedForecast[] {
  return coordinates.flatMap((coordinate) => {
    const location = weatherLocationKey(coordinate);
    const forecast = readWeatherCache(location);
    return forecast ? [{ location, forecast }] : [];
  });
}

export function useWeather(
  coordinates: Coordinate[],
  departure: string | undefined,
  contextKey: string,
) {
  const points = uniqueCoordinates(coordinates);
  const locationKey = points.map(weatherLocationKey).join('|');
  const key = JSON.stringify([contextKey, locationKey, departure]);
  const available = points.length > 0 && validDepartureLocal(departure);
  const [state, setState] = useState<WeatherState>({
    key,
    status: 'idle',
    forecasts: [],
    error: null,
    cached: false,
  });
  const controller = useRef<AbortController | null>(null);
  const revision = useRef(0);
  useEffect(
    () => () => {
      revision.current += 1;
      controller.current?.abort();
    },
    [key],
  );

  async function load(refresh = false) {
    if (!available) return;
    controller.current?.abort();
    const current = ++revision.current;
    const abort = new AbortController();
    controller.current = abort;
    const cached = cachedForecasts(points);
    const previous = state.key === key && state.forecasts.length > 0 ? state.forecasts : cached;
    const fresh =
      cached.length === points.length &&
      cached.every((entry) => Date.now() - entry.forecast.fetchedAt < WEATHER_FRESH_MS);
    if (navigator.onLine === false) {
      setState({
        key,
        status: previous.length ? 'success' : 'error',
        forecasts: previous,
        error: 'offline',
        cached: previous.length > 0,
      });
      toast.error(i18n.t('You are offline. Only a previously loaded forecast can be shown.'), {
        dismissible: true,
        closeButton: true,
      });
      return;
    }
    if (!refresh && fresh) {
      setState({ key, status: 'success', forecasts: cached, error: null, cached: true });
      return;
    }
    setState({
      key,
      status: 'loading',
      forecasts: previous,
      error: null,
      cached: previous.length > 0,
      signal: abort.signal,
    });
    try {
      const result = await requestWeatherForecasts(points, abort.signal);
      if (current !== revision.current || abort.signal.aborted) return;
      const forecasts = points.map((coordinate, index) => {
        const location = weatherLocationKey(coordinate);
        const forecast = result[index];
        writeWeatherCache(location, forecast);
        return { location, forecast };
      });
      setState({ key, status: 'success', forecasts, error: null, cached: false });
    } catch {
      if (current !== revision.current || abort.signal.aborted) return;
      setState({
        key,
        status: previous.length ? 'success' : 'error',
        forecasts: previous,
        error: 'request',
        cached: previous.length > 0,
      });
      toast.error(
        i18n.t('Weather could not be loaded. Try again. Any displayed forecast is a cached copy.'),
        { dismissible: true, closeButton: true },
      );
    }
  }
  const sameRequest = state.key === key;
  return {
    available,
    load,
    forecasts: sameRequest ? state.forecasts : [],
    loading: sameRequest && state.status === 'loading' && !state.signal?.aborted,
    error: sameRequest ? state.error : null,
    cached: sameRequest && state.cached,
    stale: !sameRequest && state.forecasts.length > 0,
  };
}
