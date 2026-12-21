import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ArrowRight, BotMessageSquare, Info, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../i18n';
import type { PlannedRoute, Waypoint } from '../domain/types';
import {
  aiReviewSections,
  buildAiRouteSummary,
  type AiReviewResult,
  type AiReviewTiming,
  type AiRouteSummary,
} from '../domain/aiReview';
import { formatPreciseDuration } from '../domain/format';
import { useAiRequest } from '../hooks/useAiRequest';
import {
  AI_PROVIDERS,
  requestAi,
  type AiConnectionState,
} from '../services/connectors/aiAssistant';
import { Dialog } from './Dialog';
import { Notification } from './Notification';
import { Button } from './ui/button';
import './AiRouteReview.css';

export function AiRouteReview({
  connection,
  route,
  timing,
  waypoints,
  stopsMinutes,
  online,
  returnFocusRef,
  onClose,
  onContinueInChat,
}: {
  connection: AiConnectionState | null;
  route: PlannedRoute | null;
  timing: AiReviewTiming | null;
  waypoints: readonly Waypoint[];
  stopsMinutes: number;
  online: boolean;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onContinueInChat: (question: string, review: string) => void;
}) {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'ru' ? 'ru' : 'en';
  const summary = useMemo(
    () => (route ? buildAiRouteSummary(route, waypoints, timing, stopsMinutes) : null),
    [route, waypoints, timing, stopsMinutes],
  );
  const revision = JSON.stringify([summary, language]);
  const [preview] = useState(() => ({ route, revision, connection }));
  const current =
    preview.route === route && preview.revision === revision && preview.connection === connection;
  useEffect(() => {
    if (!current) onClose();
  }, [current, onClose]);
  if (!current || !connection || !summary) return null;
  return (
    <ReviewDialog
      connection={connection}
      summary={summary}
      language={language}
      online={online}
      returnFocusRef={returnFocusRef}
      onClose={onClose}
      onContinueInChat={onContinueInChat}
    />
  );
}

function ReviewDialog({
  connection,
  summary,
  language,
  online,
  returnFocusRef,
  onClose,
  onContinueInChat,
}: {
  connection: AiConnectionState;
  summary: AiRouteSummary;
  language: 'ru' | 'en';
  online: boolean;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onContinueInChat: (question: string, review: string) => void;
}) {
  const { t } = useTranslation();
  const provider = AI_PROVIDERS[connection.provider].label;
  const { state, run, cancel } = useAiRequest<AiReviewResult>();
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const busy = state.status === 'pending';
  useEffect(() => {
    if (state.status === 'done') previewHeading.current?.focus({ preventScroll: true });
  }, [state.status]);
  const close = () => {
    cancel();
    onClose();
  };
  const labels = {
    pace: t('Pace and effort'),
    breaks: t('Break planning'),
    buffer: t('Time buffer'),
    limitations: t('What remains uncertain'),
  };
  return (
    <Dialog
      title={t('Quick route review')}
      description={
        state.status === 'done'
          ? undefined
          : t(
              'Only the summary below is sent to {{provider}}. Names, coordinates and departure date are not sent.',
              { provider },
            )
      }
      onClose={close}
      compact
      initialFocusRef={previewHeading}
      returnFocusRef={returnFocusRef}
      footer={
        state.status !== 'done' && (
          <div className="button-row dialog-actions ai-review-footer">
            <Button
              disabled={!online || busy}
              aria-busy={busy}
              onClick={() => {
                if (online)
                  void run((signal) =>
                    requestAi(connection, { action: 'review', language, summary }, signal),
                  );
              }}
            >
              {busy && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
              {busy
                ? t('Reviewing route plan')
                : state.status === 'error'
                  ? t('Try again')
                  : t('Get quick review')}
            </Button>
          </div>
        )
      }
    >
      {state.status === 'done' ? (
        <div className="ai-review-result">
          <p className="ai-review-intro">{t('A quick review based on the summary above.')}</p>
          <section className="ai-review-card" aria-label={t('AI recommendations')} role="status">
            <h3 ref={previewHeading} tabIndex={-1}>
              <BotMessageSquare size={18} aria-hidden="true" />
              {t('AI recommendations')}
            </h3>
            {aiReviewSections.map((section) => (
              <div className="ai-review-topic" key={section}>
                <h4>{labels[section]}</h4>
                <p className="ai-review-answer">{state.result[section]}</p>
              </div>
            ))}
          </section>
          <Button
            className="ai-review-chat-link"
            variant="secondary"
            onClick={() => {
              cancel();
              onContinueInChat(
                t('Can you explain these recommendations in more detail?'),
                aiReviewSections
                  .map((section) => `${labels[section]}: ${state.result[section]}`)
                  .join('\n'),
              );
            }}
          >
            <span className="ai-review-chat-link__icon" aria-hidden="true">
              <BotMessageSquare size={17} />
            </span>
            <span className="ai-review-chat-link__label">
              {t('Ask follow-up questions in Route chat')}
            </span>
            <ArrowRight size={16} aria-hidden="true" />
          </Button>
          <p className="ai-review-note">
            <Info size={16} aria-hidden="true" />
            {t('AI can make mistakes. Verify recommendations independently.')}
          </p>
        </div>
      ) : (
        <section className="ai-review-card" aria-label={t('Request preview')}>
          <h3 ref={previewHeading} tabIndex={-1}>
            <BotMessageSquare size={18} aria-hidden="true" />
            {t('Request preview')}
          </h3>
          <AiRouteSummaryPreview summary={summary} />
        </section>
      )}
      {state.status === 'error' ? (
        <Notification title={t('Quick route review')} variant="error" message={t(state.message)} />
      ) : (
        !online &&
        state.status !== 'done' && (
          <Notification
            title={t('Quick route review')}
            variant="warning"
            message={t('An internet connection is required to use the AI assistant.')}
          />
        )
      )}
    </Dialog>
  );
}

export function AiRouteSummaryPreview({ summary }: { summary: AiRouteSummary }) {
  const { t } = useTranslation();
  const previewDuration = formatPreciseDuration;
  const previewDistance = (metres: number) =>
    `${formatNumber(metres / 1000, { maximumFractionDigits: 3 })} ${t('km')}`;
  const { details } = summary;
  const fields = [
    [t('Activity'), t(summary.activity === 'cycling' ? 'Cycling' : 'Hiking')],
    [t('Distance'), previewDistance(summary.distanceMetres)],
    [t('Estimated moving time'), previewDuration(summary.movingSeconds)],
    [t('Planned pauses'), previewDuration(summary.pauseSeconds)],
  ];
  if (summary.ascentMetres !== undefined) {
    fields.push([t('Elevation gain'), `${formatNumber(summary.ascentMetres)} ${t('m')}`]);
  }
  if (details.totalRange) {
    fields.push([
      t('Estimated total with pauses'),
      `${previewDuration(details.totalRange.lowerSeconds)} – ${previewDuration(details.totalRange.upperSeconds)}`,
    ]);
  }
  const supportingFields = [
    [
      t('Track continuity'),
      t(
        {
          continuous: 'Continuous track',
          gaps: 'Track has gaps',
          unknown: 'Track continuity unknown',
        }[details.geometry],
      ),
    ],
  ];
  if (details.waypointPauses) {
    supportingFields.push([t('Waypoints with pauses'), formatNumber(details.waypointPauses.count)]);
    supportingFields.push([
      t('Longest waypoint pause'),
      previewDuration(details.waypointPauses.longestSeconds),
    ]);
  } else {
    supportingFields.push([t('Pause basis'), t('Total only, not assigned to waypoints')]);
  }
  if (details.stages) {
    supportingFields.push([t('Route stages'), formatNumber(details.stages.count)]);
    supportingFields.push([
      t('Longest stage'),
      t('Stage {{number}} · {{distance}}', {
        number: formatNumber(details.stages.longest.number),
        distance: previewDistance(details.stages.longest.distanceMetres),
      }),
    ]);
  }
  if (details.climbs) {
    supportingFields.push([
      t('Sustained climbs in available data'),
      formatNumber(details.climbs.count),
    ]);
    if (details.climbs.largest) {
      const { startMetres, lengthMetres, gainMetres } = details.climbs.largest;
      supportingFields.push([
        t('Largest sustained climb'),
        t('From {{start}} · {{length}} long · {{gain}} gained', {
          start: previewDistance(startMetres),
          length: previewDistance(lengthMetres),
          gain: `${formatNumber(gainMetres)} ${t('m')}`,
        }),
      ]);
    }
  }
  return (
    <>
      <dl className="ai-review-metrics">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <dl className="ai-review-support">
        {supportingFields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
