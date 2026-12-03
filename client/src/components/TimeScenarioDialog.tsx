import { useId, useMemo, useState, type RefObject } from 'react';
import { BotMessageSquare, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../i18n';
import { formatPreciseDuration } from '../domain/format';
import { prepareRouteSchedule } from '../domain/schedule';
import {
  estimateTimeScenario,
  latestScenarioDeparture,
  type TimeScenario,
} from '../domain/timeScenario';
import { paceToSpeed, speedToPace, type PersonalTimeOptions } from '../domain/time';
import type { PlannedRoute } from '../domain/types';
import { deviceTimeZone, formatUtcOffset } from '../domain/zonedTime';
import { parseDecimalValue } from '../hooks/useDecimalField';
import { useAiRequest } from '../hooks/useAiRequest';
import {
  AI_PROVIDERS,
  requestAi,
  type AiConnectionState,
} from '../services/connectors/aiAssistant';
import { Dialog } from './Dialog';
import { Notification } from './Notification';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import './AiRouteReview.css';

export function TimeScenarioDialog({
  route,
  options,
  connection,
  online,
  returnFocusRef,
  onClose,
}: {
  route: PlannedRoute;
  options: PersonalTimeOptions;
  connection: AiConnectionState | null;
  online: boolean;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const hiking = route.activity === 'hiking';
  const { speedKmh, stopsMinutes, fitness, surface } = options;
  const [paceText, setPaceText] = useState<string | null>(null);
  const [pauseText, setPauseText] = useState<string | null>(null);
  const { state, run, cancel, reset } = useAiRequest<string>();
  const currentPace = hiking ? speedToPace(speedKmh) : speedKmh;
  const inputPace = paceText === null ? currentPace : parseDecimalValue(paceText, false);
  const alternateSpeed =
    paceText === null
      ? speedKmh
      : inputPace === null
        ? null
        : hiking
          ? paceToSpeed(inputPace)
          : inputPace;
  const alternatePauses = pauseText === null ? stopsMinutes : parseDecimalValue(pauseText, true);
  const continuous = useMemo(
    () => prepareRouteSchedule(route.segments, [])?.endChain === 0,
    [route.segments],
  );
  const current = useMemo(
    () => estimateTimeScenario(route, { speedKmh, stopsMinutes, fitness, surface }),
    [route, speedKmh, stopsMinutes, fitness, surface],
  );
  const alternative = useMemo(
    () =>
      alternateSpeed === null || alternatePauses === null
        ? null
        : estimateTimeScenario(route, {
            speedKmh: alternateSpeed,
            stopsMinutes: alternatePauses,
            fitness,
            surface,
          }),
    [route, alternateSpeed, alternatePauses, fitness, surface],
  );
  const comparison =
    current && alternative ? { activity: route.activity, current, alternative } : null;
  const difference = comparison
    ? comparison.alternative.upperSeconds - comparison.current.upperSeconds
    : null;
  const changed =
    comparison &&
    (comparison.current.movingSeconds !== comparison.alternative.movingSeconds ||
      comparison.current.pauseSeconds !== comparison.alternative.pauseSeconds ||
      comparison.current.lowerSeconds !== comparison.alternative.lowerSeconds ||
      difference !== 0);
  const busy = state.status === 'pending';
  const provider = connection ? AI_PROVIDERS[connection.provider].label : null;
  const language = i18n.resolvedLanguage === 'ru' ? 'ru' : 'en';

  return (
    <Dialog
      title={t('Compare time scenarios')}
      description={t(
        'Try a different pace or total pause time. Nothing in your route or settings changes.',
      )}
      compact
      returnFocusRef={returnFocusRef}
      onClose={() => {
        cancel();
        onClose();
      }}
      footer={
        connection &&
        provider &&
        continuous &&
        state.status !== 'done' && (
          <div className="button-row dialog-actions ai-review-footer">
            <Button
              disabled={!online || busy || !changed}
              aria-busy={busy}
              aria-describedby={
                !online ? `${id}-offline` : !changed ? `${id}-comparison-hint` : undefined
              }
              onClick={() => {
                if (comparison && changed && online)
                  void run((signal) =>
                    requestAi(connection, { action: 'compare', language, comparison }, signal),
                  );
              }}
            >
              {busy ? (
                <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <BotMessageSquare size={16} aria-hidden="true" />
              )}
              {t(busy ? 'Comparing scenarios…' : 'Explain comparison with AI')}
            </Button>
          </div>
        )
      }
    >
      <div className="grid gap-4">
        <fieldset className="grid min-w-0 grid-cols-2 gap-3">
          <legend className="mb-2 text-sm font-semibold">{t('Alternative plan settings')}</legend>
          <Label className="min-w-0 justify-between" htmlFor={`${id}-pace`}>
            <span>
              {t(hiking ? 'Walking pace' : 'Speed')}{' '}
              <span className="whitespace-nowrap text-muted-foreground">
                ({t(hiking ? 'min/km' : 'km/h')})
              </span>
            </span>
            <Input
              id={`${id}-pace`}
              inputMode="decimal"
              autoComplete="off"
              maxLength={12}
              aria-invalid={alternateSpeed === null || undefined}
              value={
                paceText ??
                (currentPace === null
                  ? ''
                  : formatNumber(currentPace, { maximumFractionDigits: 2, useGrouping: false }))
              }
              onChange={(event) => {
                reset();
                setPaceText(event.currentTarget.value);
              }}
            />
          </Label>
          <Label className="min-w-0 justify-between" htmlFor={`${id}-pauses`}>
            <span>
              {t('Pauses')}{' '}
              <span className="whitespace-nowrap text-muted-foreground">({t('min')})</span>
            </span>
            <Input
              id={`${id}-pauses`}
              inputMode="decimal"
              autoComplete="off"
              maxLength={12}
              aria-invalid={alternatePauses === null || undefined}
              value={
                pauseText ??
                formatNumber(stopsMinutes, { maximumFractionDigits: 2, useGrouping: false })
              }
              onChange={(event) => {
                reset();
                setPauseText(event.currentTarget.value);
              }}
            />
          </Label>
        </fieldset>
        <p className="text-sm text-muted-foreground">
          {t('This compares total pauses, not the waypoint schedule.')}
        </p>
        {!continuous && (
          <p className="text-sm text-muted-foreground">
            {t(
              'These estimates cover recorded sections only. AI comparison is unavailable for incomplete tracks.',
            )}
          </p>
        )}
        {(!current || !alternative) && (
          <p role="status" id={`${id}-comparison-hint`}>
            {t('Enter a usable pace and a pause duration of zero or more.')}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          {current && <ScenarioCard title={t('Current plan')} value={current} />}
          {alternative && <ScenarioCard title={t('Alternative plan')} value={alternative} />}
        </div>
        {difference !== null && (
          <p className="text-sm font-semibold" id={`${id}-comparison-hint`} aria-live="polite">
            {!changed
              ? t(
                  'Both plans are identical. Change the alternative pace or pause time to compare them.',
                )
              : difference === 0
                ? t('Same upper time estimate')
                : t(
                    difference > 0
                      ? 'Upper estimate: {{duration}} longer'
                      : 'Upper estimate: {{duration}} shorter',
                    { duration: formatPreciseDuration(Math.abs(difference)) },
                  )}
          </p>
        )}
        <ArrivalDeadline
          scenario={continuous && current && current.upperSeconds > 0 ? current : null}
        />
        {provider && continuous && (
          <p className="text-sm text-muted-foreground">
            {t(
              'AI sends only the activity type and the time estimates shown here to {{provider}}.',
              { provider },
            )}
          </p>
        )}
        {provider && continuous && !online && (
          <p className="text-sm text-muted-foreground" id={`${id}-offline`}>
            {t('An internet connection is required to use the AI assistant.')}
          </p>
        )}
        {connection && state.status === 'done' && (
          <section className="ai-review-card" role="status">
            <h3>{t('AI explanation')}</h3>
            <p className="ai-review-answer">{state.result}</p>
          </section>
        )}
        {state.status === 'error' && (
          <Notification
            title={t('Compare time scenarios')}
            message={t(state.message)}
            variant="error"
          />
        )}
      </div>
    </Dialog>
  );
}

function ArrivalDeadline({ scenario }: { scenario: TimeScenario | null }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [deadline, setDeadline] = useState('');
  const timeZone = deviceTimeZone();
  const departure = deadline ? latestScenarioDeparture(deadline, scenario, timeZone) : null;
  let status: string | undefined;
  if (departure === 'missing') {
    status = t('This arrival time is skipped when clocks go forward. Choose a time that exists.');
  } else if (departure === 'ambiguous') {
    status = t('This arrival time happens twice when clocks go back. Choose a different time.');
  } else if (departure) {
    const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${departure.local}:00Z`));
    status = t('Latest departure: {{date}} ({{offset}})', {
      date,
      offset: formatUtcOffset(departure.offsetMinutes),
    });
  } else if (!scenario || !timeZone || deadline) {
    status = t('Latest departure unavailable.');
  }

  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{t('Desired arrival deadline')}</Label>
      <Input
        id={id}
        type="datetime-local"
        value={deadline}
        disabled={!scenario || !timeZone}
        aria-describedby={`${id}-hint ${id}-result`}
        aria-invalid={
          Boolean(deadline && (!departure || typeof departure === 'string')) || undefined
        }
        onChange={(event) => setDeadline(event.currentTarget.value)}
        className="dark:[color-scheme:dark]"
      />
      <p id={`${id}-hint`} className="text-sm text-muted-foreground empty:hidden">
        {timeZone &&
          t(
            'Uses the current plan’s upper estimate with pauses and your device time zone ({{timezone}}).',
            {
              timezone: timeZone,
            },
          )}
      </p>
      <p role="status" id={`${id}-result`} className="text-sm font-semibold empty:absolute">
        {status}
      </p>
    </div>
  );
}

function ScenarioCard({ title, value }: { title: string; value: TimeScenario }) {
  const { t } = useTranslation();
  return (
    <section className="ai-review-card" aria-label={title}>
      <h3>{title}</h3>
      <dl className="grid gap-2 text-sm">
        <div>
          <dt className="text-muted-foreground">{t('Estimated moving time')}</dt>
          <dd>{formatPreciseDuration(value.movingSeconds)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t('Planned pauses')}</dt>
          <dd>{formatPreciseDuration(value.pauseSeconds)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t('Estimated total with pauses')}</dt>
          <dd>
            {formatPreciseDuration(value.lowerSeconds)} –{' '}
            {formatPreciseDuration(value.upperSeconds)}
          </dd>
        </div>
      </dl>
    </section>
  );
}
