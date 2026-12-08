import { useId, useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Clock3 } from 'lucide-react';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { LocalDateTimePicker } from './LocalDateTimePicker';
import { useDecimalField } from '../hooks/useDecimalField';
import {
  estimateRouteSchedule,
  prepareRouteSchedule,
  validDepartureLocal,
  validPauseMinutes,
  type ScheduleUnavailable,
} from '../domain/schedule';
import { formatUtcOffset } from '../domain/zonedTime';
import type { Coordinate, PlannedRoute, StopKind, Waypoint } from '../domain/types';
import { isStopKind, stopLabels } from '../domain/waypointStop';
import { PlannerChoice } from './PlannerChoice';
import { StopIcon } from './StopIcon';
import { RouteCalendarActions, type RouteCalendarInput } from './RouteCalendarActions';

import './RouteSchedule.css';
import './disclosures.css';

const emptySegments: Coordinate[][] = [];
const stopOptions = [
  { value: '', label: 'No stop type' },
  ...Object.keys(stopLabels)
    .filter(isStopKind)
    .map((kind) => ({
      value: kind,
      label: stopLabels[kind],
    })),
] satisfies { value: StopKind | ''; label: string }[];

export interface RouteScheduleProps {
  route: PlannedRoute | null;
  showHeading?: boolean;
  calendar?: RouteCalendarInput;
  /** Editor waypoints, not the possibly older waypoint metadata in a routing response. */
  waypoints: Waypoint[];
  departureLocal?: string;
  /** Moving-only seconds (e.g. estimatePersonalTime(...).moving), NEVER total including stops. */
  movingSeconds: number | null;
  /** True when that moving estimate is the top of the personal range because heights are incomplete. */
  movingAtRangeTop?: boolean;
  geometryCurrent?: boolean;
  /** Change on route/session switches to discard unfinished input buffers. */
  contextKey?: string;
  /** IANA timezone for daylight-saving transitions. Omit to keep a floating clock. */
  timeZone?: string;
  onDepartureLocal: (value: string | undefined) => void;
  onWaypointPause: (id: string, value: number) => void;
  onWaypointStopKind?: (id: string, value: StopKind | undefined) => void;
}
const reasons: Record<ScheduleUnavailable, string> = {
  departure: 'Choose a local departure date and time to see arrivals.',
  'moving-time': 'A valid moving-time estimate is needed for the schedule.',
  geometry: 'Usable route geometry is needed for the schedule.',
  waypoints: 'At least two ordered waypoints must match the route to show arrivals.',
  'unmatched-waypoint': 'This waypoint does not match the route; later arrivals are unavailable.',
  disconnected: 'This track has a gap; arrival times across it are unavailable.',
  pause: 'Enter whole pause minutes from 0 to 10080.',
  'date-overflow': 'The arrival date is outside the supported calendar range.',
  'missing-time': 'This departure is skipped when clocks go forward. Choose a time that exists.',
  'ambiguous-time': 'This departure happens twice when clocks go back. Choose a different time.',
};

function DepartureField({
  value,
  onCommit,
}: {
  value?: string;
  onCommit: RouteScheduleProps['onDepartureLocal'];
}) {
  const { t } = useTranslation();
  const id = useId();
  const [buffer, setBuffer] = useState(value ?? '');
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setBuffer(value ?? '');
    setInvalid(false);
  }, [value]);
  function commit(next = buffer) {
    if (next && !validDepartureLocal(next)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (next !== (value ?? '')) onCommit(next || undefined);
  }
  return (
    <div className="route-schedule-departure personal-time-field">
      <input
        data-testid="departure-local"
        autoComplete="off"
        tabIndex={-1}
        aria-hidden="true"
        className="route-schedule-departure-input"
        value={buffer}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(event) => {
          setBuffer(event.target.value);
          setInvalid(false);
        }}
        onBlur={() => commit()}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            commit();
          }
        }}
      />
      <LocalDateTimePicker
        label={t('Local departure date and time')}
        timeLabel={t('Departure time')}
        value={buffer}
        invalid={invalid}
        describedBy={invalid ? `${id}-error` : undefined}
        onChange={(next) => {
          setBuffer(next ?? '');
          commit(next ?? '');
        }}
      />
      {invalid && (
        <p id={`${id}-error`} role="alert">
          {t('Enter a valid local date and time.')}
        </p>
      )}
    </div>
  );
}
function PauseField({
  waypoint,
  pointLabel,
  onCommit,
}: {
  waypoint: Waypoint;
  pointLabel: string;
  onCommit: RouteScheduleProps['onWaypointPause'];
}) {
  const { t } = useTranslation();
  const id = useId();
  const { invalid, ...field } = useDecimalField(
    waypoint.pauseMinutes ?? 0,
    (value) => onCommit(waypoint.id, value),
    true,
    waypoint.id,
    validPauseMinutes,
  );
  return (
    <div className="route-schedule-pause personal-time-field">
      <Label htmlFor={id}>{t('Pause (minutes)')}</Label>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        {...field}
        aria-label={`${t('Pause (minutes)')}: ${pointLabel}`}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
      />
      {invalid && (
        <p id={`${id}-error`} role="alert">
          {t('Enter whole pause minutes from 0 to 10080.')}
        </p>
      )}
    </div>
  );
}
export function RouteSchedule({
  route,
  waypoints,
  departureLocal,
  movingSeconds,
  movingAtRangeTop = false,
  geometryCurrent = true,
  contextKey,
  timeZone,
  showHeading = true,
  calendar,
  onDepartureLocal,
  onWaypointPause,
  onWaypointStopKind,
}: RouteScheduleProps) {
  const { t, i18n } = useTranslation();
  const segments = geometryCurrent ? (route?.segments ?? emptySegments) : emptySegments;
  const coordinatesKey = JSON.stringify(waypoints.map((point) => point.coordinate));
  const coordinates = useMemo<Coordinate[]>(() => JSON.parse(coordinatesKey), [coordinatesKey]);
  const timingAvailable =
    validDepartureLocal(departureLocal) &&
    movingSeconds !== null &&
    Number.isFinite(movingSeconds) &&
    movingSeconds >= 0;
  const prepared = useMemo(
    () => (timingAvailable ? prepareRouteSchedule(segments, coordinates) : null),
    [segments, coordinates, timingAvailable],
  );
  const schedule = useMemo(
    () =>
      estimateRouteSchedule(
        { segments, waypoints, departureLocal },
        movingSeconds ?? NaN,
        prepared,
        timeZone,
      ),
    [segments, waypoints, departureLocal, movingSeconds, prepared, timeZone],
  );
  const language = i18n.resolvedLanguage || 'en';
  const formatter = useMemo(
    () =>
      new Intl.DateTimeFormat(language, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }),
    [language],
  );
  function time(value: string | null, offset: number | null = null) {
    return value ? (
      <time dateTime={value}>
        {formatter.format(new Date(`${value}:00Z`))}
        {offset !== null && (
          <span className="route-schedule-offset"> {formatUtcOffset(offset)}</span>
        )}
      </time>
    ) : (
      <span>{t('Unavailable')}</span>
    );
  }
  return (
    <section className="route-schedule" aria-label={t('Route schedule')}>
      {showHeading && (
        <div className="section-heading">
          <h2>
            <Clock3 size={16} aria-hidden="true" />
            {t('Route schedule')}
          </h2>
        </div>
      )}
      <DepartureField
        key={`departure:${contextKey ?? route?.id}`}
        value={departureLocal}
        onCommit={onDepartureLocal}
      />
      {schedule.unavailable && (
        <p className="route-schedule-notice">{t(reasons[schedule.unavailable])}</p>
      )}
      <ol className="route-schedule-list">
        {schedule.rows.map((row, index) => {
          const { waypoint } = row;
          const [longitude, latitude] = waypoint.coordinate;
          const position = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
          const name = waypoint.name.trim();
          const hasName = Boolean(name && name !== position);
          const label = hasName
            ? name
            : t(index === 0 ? 'Start' : index === schedule.rows.length - 1 ? 'Finish' : 'Waypoint');
          const title = `${index + 1}. ${label}`;
          const pointLabel = hasName ? name : title;
          return (
            <li key={`${contextKey ?? route?.id}:${waypoint.id}`}>
              <header>
                <h4>{title}</h4>
                {!hasName && <p className="route-schedule-position">{position}</p>}
              </header>
              <dl className="route-schedule-times">
                <div>
                  <dt>{t('Arrival')}</dt>
                  <dd>
                    {time(row.arrivalLocal, row.arrivalOffsetMinutes)}
                    {row.dayOffset !== null && row.dayOffset > 0 && (
                      <span className="route-schedule-day">
                        {t('Day +{{count}}', { count: row.dayOffset })}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t('Departure after pause')}</dt>
                  <dd>{time(row.departureLocal, row.departureOffsetMinutes)}</dd>
                </div>
              </dl>
              <PauseField waypoint={waypoint} pointLabel={pointLabel} onCommit={onWaypointPause} />
              {onWaypointStopKind && (
                <div className="route-schedule-stop-kind">
                  <span>
                    {row.waypoint.stopKind && <StopIcon kind={row.waypoint.stopKind} />}
                    {t('Stop type')}
                  </span>
                  <PlannerChoice<StopKind | ''>
                    label={`${t('Stop type')}: ${pointLabel}`}
                    value={row.waypoint.stopKind ?? ''}
                    options={stopOptions}
                    onChange={(value) => onWaypointStopKind(row.waypoint.id, value || undefined)}
                  />
                </div>
              )}
              {row.unavailable && row.unavailable !== schedule.unavailable && (
                <p className="fine-print">{t(reasons[row.unavailable])}</p>
              )}
            </li>
          );
        })}
      </ol>
      <p className="route-schedule-finish">
        <strong>{t('Route end after all pauses')}</strong>{' '}
        {time(schedule.finishLocal, schedule.finishOffsetMinutes)}
      </p>
      {calendar && (
        <RouteCalendarActions
          key={`calendar:${calendar.routeId}`}
          input={{
            ...calendar,
            description: [
              calendar.description,
              route
                ? t('Distance: {{distance}} km', {
                    distance: (route.stats.distance / 1000).toLocaleString(language, {
                      maximumFractionDigits: 1,
                    }),
                  })
                : '',
              t('Waypoint pauses: {{minutes}} minutes', {
                minutes: waypoints.reduce((sum, point) => sum + (point.pauseMinutes ?? 0), 0),
              }),
            ]
              .filter(Boolean)
              .join('\n'),
          }}
          departureLocal={departureLocal}
          durationSeconds={
            schedule.finishLocal && !schedule.unavailable && movingSeconds !== null
              ? movingSeconds +
                waypoints.reduce((sum, point) => sum + (point.pauseMinutes ?? 0) * 60, 0)
              : null
          }
          location={waypoints[0]?.name ?? ''}
        />
      )}
      <details className="route-schedule-explanation planner-disclosure">
        <summary className="section-heading">
          <span>{t('How arrival times are estimated')}</span>
          <span className="disclosure-toggle" aria-hidden="true">
            <ChevronDown size={18} />
          </span>
        </summary>
        <div className="route-schedule-explanation-body">
          <p className="fine-print">
            {timeZone
              ? t(
                  'Arrivals use the timezone of this device ({{timezone}}) and shift when daylight saving changes. A repeated hour shows its UTC offset. A route in another timezone can differ from this clock.',
                  { timezone: timeZone },
                )
              : t('Local clock times; timezone and daylight-saving changes are not applied.')}
          </p>
          <p className="fine-print">
            {t(
              'Waypoint pauses apply after arrival and replace aggregate stops for this schedule only.',
            )}
          </p>
          <p className="fine-print">
            {t(
              'Arrivals use the personal moving estimate and pauses on stops, not the time range or aggregate stops.',
            )}
          </p>
          <p className="fine-print">
            {t(
              'Moving time is distributed by distance along the route; local terrain and speed may vary.',
            )}
          </p>
          {movingAtRangeTop && (
            <p className="fine-print">
              {t(
                'Complete heights unavailable: climbing is not included. A single time estimate uses the top of the range.',
              )}
            </p>
          )}
        </div>
      </details>
    </section>
  );
}
