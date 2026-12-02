import { useRef, useState, type RefObject } from 'react';
import { BotMessageSquare, ChevronRight, Info, LoaderCircle, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../i18n';
import type { PlannedRoute } from '../domain/types';
import { formatDuration } from '../domain/format';
import { useAiRequest } from '../hooks/useAiRequest';
import {
  AI_PROVIDERS,
  requestAi,
  type AiConnectionState,
  type AiRouteSummary,
} from '../services/connectors/aiAssistant';
import { Dialog } from './Dialog';
import { Notification } from './Notification';
import { Button } from './ui/button';
import './AiRouteReview.css';

export function AiRouteReview({
  connection,
  route,
  movingSeconds,
  stopsMinutes,
  online,
}: {
  connection: AiConnectionState;
  route: PlannedRoute | null;
  movingSeconds: number | null;
  stopsMinutes: number;
  online: boolean;
}) {
  const { t, i18n } = useTranslation();
  const trigger = useRef<HTMLButtonElement>(null);
  const language = i18n.resolvedLanguage === 'ru' ? 'ru' : 'en';
  const summary: AiRouteSummary | null =
    route && movingSeconds !== null
      ? {
          activity: route.activity,
          distanceMetres: Math.round(route.stats.distance),
          movingSeconds: Math.round(movingSeconds),
          pauseSeconds: Math.round(stopsMinutes * 60),
          ...(route.stats.ascent === undefined
            ? {}
            : { ascentMetres: Math.round(route.stats.ascent) }),
        }
      : null;
  const revision = JSON.stringify([summary, language]);
  const [preview, setPreview] = useState<{ route: PlannedRoute; revision: string } | null>(null);
  if (preview && (preview.route !== route || preview.revision !== revision)) setPreview(null);
  const open = preview && preview.route === route && preview.revision === revision;
  return (
    <>
      <div className="ai-review-entry">
        <Button
          ref={trigger}
          type="button"
          variant="ghost"
          className="ai-review-trigger"
          aria-haspopup="dialog"
          disabled={!summary}
          onClick={() => {
            if (route && summary) setPreview({ route, revision });
          }}
        >
          <BotMessageSquare size={18} aria-hidden="true" />
          <span>{t('Review route plan')}</span>
          <ChevronRight size={18} aria-hidden="true" />
        </Button>
      </div>
      {open && summary && (
        <ReviewDialog
          connection={connection}
          summary={summary}
          language={language}
          online={online}
          returnFocusRef={trigger}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  );
}

function ReviewDialog({
  connection,
  summary,
  language,
  online,
  returnFocusRef,
  onClose,
}: {
  connection: AiConnectionState;
  summary: AiRouteSummary;
  language: 'ru' | 'en';
  online: boolean;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const provider = AI_PROVIDERS[connection.provider].label;
  const { state, run, cancel } = useAiRequest<string>();
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const busy = state.status === 'pending';
  const close = () => {
    cancel();
    onClose();
  };
  const previewDuration = (seconds: number) => {
    const remainder = seconds % 60;
    const minutes = seconds - remainder;
    if (!remainder) return formatDuration(minutes);
    const residual = t('{{seconds}} s', { seconds: formatNumber(remainder) });
    return minutes ? `${formatDuration(minutes)} ${residual}` : residual;
  };
  const fields = [
    [t('Activity'), t(summary.activity === 'cycling' ? 'Cycling' : 'Hiking')],
    [
      t('Distance'),
      `${formatNumber(summary.distanceMetres / 1000, { maximumFractionDigits: 3 })} ${t('km')}`,
    ],
    [t('Estimated moving time'), previewDuration(summary.movingSeconds)],
    [t('Planned pauses'), previewDuration(summary.pauseSeconds)],
  ];
  if (summary.ascentMetres !== undefined) {
    fields.push([t('Elevation gain'), `${formatNumber(summary.ascentMetres)} ${t('m')}`]);
  }
  return (
    <Dialog
      title={t('Review route plan')}
      description={
        state.status === 'done'
          ? undefined
          : t(
              'Only the summary below is sent to {{provider}}. Coordinates and route names are not sent.',
              { provider },
            )
      }
      onClose={close}
      compact
      initialFocusRef={previewHeading}
      returnFocusRef={returnFocusRef}
      footer={
        <div className="button-row dialog-actions ai-review-footer">
          <Button
            disabled={state.status !== 'done' && (!online || busy)}
            aria-busy={busy}
            onClick={() => {
              if (state.status === 'done') close();
              else if (online)
                void run((signal) =>
                  requestAi(connection, { action: 'review', language, summary }, signal),
                );
            }}
          >
            {busy ? (
              <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
            ) : (
              state.status !== 'done' && <Send size={16} aria-hidden="true" />
            )}
            {state.status === 'done'
              ? t('Done')
              : busy
                ? t('Reviewing route plan')
                : t('Send to {{provider}}', { provider })}
          </Button>
        </div>
      }
    >
      {state.status === 'done' ? (
        <div className="ai-review-result">
          <section className="ai-review-card" aria-label={t('AI recommendations')} role="status">
            <h3>
              <BotMessageSquare size={18} aria-hidden="true" />
              {t('AI recommendations')}
            </h3>
            <p className="ai-review-answer">{state.result}</p>
          </section>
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
          <dl className="ai-review-metrics">
            {fields.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {state.status === 'error' ? (
        <Notification title={t('Review route plan')} variant="error" message={t(state.message)} />
      ) : (
        !online &&
        state.status !== 'done' && (
          <Notification
            title={t('Review route plan')}
            variant="warning"
            message={t('An internet connection is required to use the AI assistant.')}
          />
        )
      )}
    </Dialog>
  );
}
