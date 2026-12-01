import { CloudRain, Droplets, Wind } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMemo } from 'react';
import { useWeather } from '../hooks/useWeather';
import {
  weatherHourLimit,
  weatherHours,
  weatherLocationKey,
  WEATHER_FRESH_MS,
  type WeatherForecast,
  type WeatherHour,
} from '../domain/weather';
import { weatherSamples } from '../domain/weatherRoute';
import { zonedHour } from '../domain/zonedTime';
import type { Coordinate } from '../domain/types';
import { formatDistance } from '../domain/format';
import { formatNumber } from '../i18n';
import { Button } from './ui/button';
import { CompassIcon } from './CompassIcon';
import './RouteWeather.css';

function temperatureTone(temperature: number | null) {
  if (temperature === null) return 'unknown';
  if (temperature <= 0) return 'cold';
  if (temperature < 10) return 'cool';
  if (temperature < 22) return 'mild';
  return 'warm';
}
function Meter({ value }: { value: number | null }) {
  if (value === null) return null;
  const width = `${Math.min(100, Math.max(0, value))}%`;
  return (
    <span className="route-weather-meter" aria-hidden="true">
      <span style={{ width }} />
    </span>
  );
}
function WindCompass({ direction }: { direction: number | null }) {
  if (direction === null) return null;
  return (
    <span className="route-weather-compass" aria-hidden="true">
      <CompassIcon rotation={direction} />
    </span>
  );
}
function hourAt(forecast: WeatherForecast, atLocal: string, timeZone?: string): WeatherHour | null {
  const key =
    timeZone && timeZone !== forecast.timezone
      ? zonedHour(atLocal, timeZone, forecast.timezone)
      : `${atLocal.slice(0, 13)}:00`;
  if (!key) return null;
  return forecast.hours.find((hour) => hour.time === key) ?? null;
}

export function RouteWeather({
  coordinate,
  segments,
  movingSeconds = null,
  timeZone,
  departureLocal,
  contextKey,
}: {
  coordinate?: Coordinate;
  segments?: Coordinate[][];
  movingSeconds?: number | null;
  timeZone?: string;
  departureLocal?: string;
  contextKey: string;
}) {
  const { t, i18n } = useTranslation();
  const trackKey = JSON.stringify(
    segments?.some((segment) => segment.length > 0) ? segments : coordinate ? [[coordinate]] : [],
  );
  const samples = useMemo(
    () =>
      weatherSamples(
        JSON.parse(trackKey) as Coordinate[][],
        departureLocal,
        movingSeconds,
        timeZone,
      ),
    [trackKey, departureLocal, movingSeconds, timeZone],
  );
  const weather = useWeather(
    samples.map((sample) => sample.coordinate),
    departureLocal,
    contextKey,
  );
  const forecast = samples[0]
    ? weather.forecasts.find(
        (entry) => entry.location === weatherLocationKey(samples[0].coordinate),
      )?.forecast
    : undefined;
  const hours =
    forecast && departureLocal
      ? weatherHours(forecast, departureLocal, weatherHourLimit(movingSeconds))
      : [];
  const first = hours[0];
  const language = i18n.resolvedLanguage || 'en';
  const value = (number: number | null, unit: string) =>
    number === null
      ? t('Unavailable')
      : `${formatNumber(number, { maximumFractionDigits: 1 })} ${unit}`;
  function localTime(time: string, clock = false) {
    const options: Intl.DateTimeFormatOptions = clock
      ? { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }
      : { timeZone: 'UTC', dateStyle: 'short', timeStyle: 'short' };
    return new Intl.DateTimeFormat(language, options).format(new Date(`${time}:00Z`));
  }
  const outdated = forecast && Date.now() - forecast.fetchedAt >= WEATHER_FRESH_MS;
  return (
    <section
      className="route-weather"
      aria-label={t('Weather along the route')}
      aria-busy={weather.loading}
    >
      <p className="fine-print">
        {t(
          'Loading sends up to five points along the route, longitude and latitude only, to Open-Meteo. Forecasts are cached on this device for up to 24 hours.',
        )}
      </p>
      <p className="fine-print">
        {t(
          'The hourly list at the start uses the departure clock in the forecast timezone. Points farther along use the estimated arrival and do not include stops. The forecast does not change route timing or geometry.',
        )}
      </p>
      {!weather.available && (
        <p>{t('Choose a departure date and time in Route schedule to load weather.')}</p>
      )}
      {weather.stale && (
        <p role="status">
          {t('The start or departure changed. Load a forecast for the new selection.')}
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={!weather.available || weather.loading}
        onClick={() => void weather.load(Boolean(forecast))}
      >
        {weather.loading
          ? t('Loading weather…')
          : forecast
            ? t('Refresh forecast')
            : t('Load forecast')}
      </Button>
      {forecast && (
        <>
          <div className="route-weather-meta">
            <p className="fine-print">
              {t('Timezone at start: {{timezone}}', { timezone: forecast.timezone })}
            </p>
            <p className="fine-print">
              {t('Loaded: {{time}}', {
                time: new Intl.DateTimeFormat(language, {
                  dateStyle: 'short',
                  timeStyle: 'short',
                  timeZone: forecast.timezone,
                }).format(new Date(forecast.fetchedAt)),
              })}
            </p>
            {(weather.cached || outdated) && (
              <p role="status">
                {outdated
                  ? t('This cached forecast is over 30 minutes old. Refresh when online.')
                  : t('Showing a cached forecast.')}
              </p>
            )}
          </div>
          {!first ? (
            <p role="status">
              {t(
                'No forecast for this departure. Open-Meteo provides up to 16 days ahead, depending on data availability.',
              )}
            </p>
          ) : (
            <>
              <h3>{t('Forecast near departure')}</h3>
              <div className="route-weather-board">
                <div className="route-weather-hero">
                  <time dateTime={first.time}>{localTime(first.time)}</time>
                  <dl className="route-weather-highlight">
                    <div>
                      <dt>{t('Temperature')}</dt>
                      <dd>{value(first.temperature, '°C')}</dd>
                    </div>
                    <div>
                      <dt>{t('Feels like')}</dt>
                      <dd>{value(first.apparent, '°C')}</dd>
                    </div>
                  </dl>
                </div>
                <dl className="route-weather-metrics">
                  <div>
                    <dt>
                      <Droplets size={14} aria-hidden="true" />
                      {t('Precipitation probability')}
                    </dt>
                    <dd>
                      {value(first.probability, '%')}
                      <Meter value={first.probability} />
                    </dd>
                  </div>
                  <div>
                    <dt>
                      <CloudRain size={14} aria-hidden="true" />
                      {t('Precipitation')}
                    </dt>
                    <dd>{value(first.precipitation, t('mm'))}</dd>
                  </div>
                  <div>
                    <dt>
                      <Wind size={14} aria-hidden="true" />
                      {t('Wind')}
                    </dt>
                    <dd>{value(first.wind, t('km/h'))}</dd>
                  </div>
                  <div>
                    <dt>
                      <Wind size={14} aria-hidden="true" />
                      {t('Wind gusts')}
                    </dt>
                    <dd>{value(first.gusts, t('km/h'))}</dd>
                  </div>
                  <div className="route-weather-direction">
                    <dt>{t('Wind from')}</dt>
                    <dd>
                      <span>{value(first.direction, '°')}</span>
                      <WindCompass direction={first.direction} />
                    </dd>
                  </div>
                </dl>
              </div>
              {samples.length > 1 && (
                <>
                  <h3>{t('Along the route')}</h3>
                  <p className="fine-print">
                    {t(
                      'Conditions at points along the route use the estimated arrival time, without stops. This is not a forecast for every place on the ride.',
                    )}
                  </p>
                  <ol className="route-weather-route" aria-label={t('Along the route')}>
                    {samples.map((sample) => {
                      const point = weather.forecasts.find(
                        (entry) => entry.location === weatherLocationKey(sample.coordinate),
                      )?.forecast;
                      const hour = point ? hourAt(point, sample.atLocal, timeZone) : null;
                      return (
                        <li key={`${sample.distanceMetres}:${sample.coordinate.join(',')}`}>
                          <p>
                            {t('{{distance}} from the start', {
                              distance: formatDistance(sample.distanceMetres),
                            })}
                          </p>
                          <time dateTime={sample.atLocal}>{localTime(sample.atLocal)}</time>
                          {hour ? (
                            <p>
                              {value(hour.temperature, '°C')}
                              {' · '}
                              {value(hour.probability, '%')}
                              {' · '}
                              {value(hour.wind, t('km/h'))}
                            </p>
                          ) : (
                            <p>{t('No forecast for this point.')}</p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}
              <h3>{t('Hourly forecast at start')}</h3>
              <ol className="route-weather-hours">
                {hours.map((hour) => (
                  <li key={hour.time} data-tone={temperatureTone(hour.temperature)}>
                    <time dateTime={hour.time}>{localTime(hour.time, true)}</time>
                    <dl>
                      <div>
                        <dt className="sr-only">{t('Temperature')}</dt>
                        <dd>{value(hour.temperature, '°C')}</dd>
                      </div>
                      <div>
                        <dt className="sr-only">{t('Precipitation probability')}</dt>
                        <dd>
                          {value(hour.probability, '%')}
                          <Meter value={hour.probability} />
                        </dd>
                      </div>
                      <div>
                        <dt className="sr-only">{t('Wind')}</dt>
                        <dd>{value(hour.wind, t('km/h'))}</dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ol>
            </>
          )}
        </>
      )}
      <p className="fine-print">
        {t(
          'Hourly values are approximate. Precipitation and gusts refer to the preceding hour. Local-clock forecasts do not resolve ambiguous or missing daylight-saving hours.',
        )}
      </p>
      <p className="fine-print">
        <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">
          Open-Meteo
        </a>
        {' · '}
        <a
          href="https://creativecommons.org/licenses/by/4.0/"
          target="_blank"
          rel="noopener noreferrer"
        >
          CC BY 4.0
        </a>
      </p>
    </section>
  );
}
