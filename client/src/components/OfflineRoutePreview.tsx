import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { projectRouteCardGeometry } from '../domain/routeCard';
import type { Coordinate, Waypoint } from '../domain/types';
import { isStopKind, stopLabels } from '../domain/waypointStop';
import { StopIcon } from './StopIcon';

function equal([lng, lat]: Coordinate, [otherLng, otherLat]: Coordinate) {
  return lat === otherLat && (lng === otherLng || Math.abs(lng - otherLng) === 360);
}

function draw(segments: Coordinate[][], waypoints: Waypoint[]) {
  const lines = segments.filter((segment) => segment.length);
  const first = lines[0]?.[0] ?? waypoints[0]?.coordinate;
  if (!first) return null;
  const last = lines.at(-1)?.at(-1) ?? waypoints.at(-1)?.coordinate ?? first;
  const stops = waypoints.filter(
    ({ coordinate, stopKind }) =>
      stopKind || (!equal(coordinate, first) && !equal(coordinate, last)),
  );
  const points = projectRouteCardGeometry(
    [
      ...lines,
      ...[first, last, ...stops.map(({ coordinate }) => coordinate)].map((point) => [point]),
    ],
    { x: 14, y: 14, width: 292, height: 132 },
    false,
  );
  return {
    lines: points.slice(0, lines.length),
    start: points[lines.length][0],
    finish: points[lines.length + 1][0],
    showFinish: lines.some((line) => line.length > 1) || waypoints.length > 1,
    stops: stops.map(({ id, name, stopKind }, index) => ({
      id,
      name,
      stopKind,
      point: points[lines.length + 2 + index][0],
    })),
  };
}

export function OfflineRoutePreview({
  segments,
  waypoints,
}: {
  segments: Coordinate[][];
  waypoints: Waypoint[];
}) {
  const { t } = useTranslation();
  const drawing = useMemo(() => draw(segments, waypoints), [segments, waypoints]);
  if (!drawing) return null;
  const { start, finish, stops, showFinish, lines } = drawing;

  return (
    <figure className="offline-route-preview">
      <svg viewBox="0 0 320 160" role="img" aria-label={t('Offline route outline')}>
        {lines.map((line, index) =>
          line.length > 1 ? (
            <polyline
              className="offline-route-line"
              key={index}
              points={line.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')}
            />
          ) : (
            <circle
              key={index}
              cx={line[0][0]}
              cy={line[0][1]}
              r={2}
              className="offline-route-track-point"
            />
          ),
        )}
        {stops.map(({ id, name, stopKind, point: [x, y] }) =>
          stopKind ? null : (
            <circle key={id} cx={x} cy={y} r={3} className="offline-route-marker">
              {name && <title>{name}</title>}
            </circle>
          ),
        )}
        {showFinish && (
          <rect
            x={finish[0] - 6}
            y={finish[1] - 6}
            width={12}
            height={12}
            rx={1}
            className="offline-route-marker"
          >
            <title>{t('Finish')}</title>
          </rect>
        )}
        <circle
          cx={start[0]}
          cy={start[1]}
          r={5}
          className="offline-route-marker offline-route-start"
        >
          <title>{t('Start')}</title>
        </circle>
        {stops.map(
          ({ id, name, stopKind, point: [x, y] }) =>
            stopKind && (
              <g key={id} transform={`translate(${x - 8} ${y - 8})`}>
                <title>{[name, t(stopLabels[stopKind])].filter(Boolean).join(' · ')}</title>
                <circle cx={8} cy={8} r={9} className="offline-route-marker" />
                <StopIcon kind={stopKind} />
              </g>
            ),
        )}
      </svg>
      <figcaption>
        <span>
          <b aria-hidden="true">●</b> {t('Start')}
        </span>
        {showFinish && (
          <span>
            <b aria-hidden="true">□</b> {t('Finish')}
          </span>
        )}
        {stops.some(({ stopKind }) => !stopKind) && (
          <span>
            <b aria-hidden="true">◦</b> {t('Route stops')}
          </span>
        )}
        {Object.keys(stopLabels)
          .filter(isStopKind)
          .map(
            (kind) =>
              stops.some(({ stopKind }) => stopKind === kind) && (
                <span key={kind} className="inline-flex items-center gap-1">
                  <StopIcon kind={kind} size={14} /> {t(stopLabels[kind])}
                </span>
              ),
          )}
      </figcaption>
    </figure>
  );
}
