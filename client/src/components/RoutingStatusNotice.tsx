import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';
import type { RoutingDiagnostics } from '../services/routing';
import { Button } from './ui/button';

export type RoutingStatus = 'not-configured' | 'unavailable' | 'limited';

export function RoutingStatusNotice({
  state,
  diagnostics,
  checking,
  onSetup,
  onCheck,
}: {
  state: RoutingStatus;
  diagnostics: RoutingDiagnostics;
  checking: boolean;
  onSetup: () => void;
  onCheck: () => void;
}) {
  const { t } = useTranslation();
  const title = t(
    state === 'not-configured'
      ? 'Automatic routing is not configured'
      : state === 'unavailable'
        ? 'Automatic routing status unavailable'
        : 'Automatic routing limit reached',
  );
  const description = t(
    state === 'not-configured'
      ? 'Manual planning, GPX and saved routes remain available.'
      : state === 'unavailable'
        ? 'Check your connection and try again. Manual planning, GPX and saved routes remain available.'
        : 'Wait before retrying. Check provider account limits if the issue continues.',
  );

  return (
    <section className="configuration-note" data-state={state} role="status">
      <span className="configuration-note__icon" aria-hidden="true">
        <Info size={18} />
      </span>
      <div className="configuration-note__main">
        <div className="configuration-note__content">
          <strong className="configuration-note__title">{title}</strong>
          <p className="configuration-note__description">{description}</p>
          {diagnostics.requestId && (
            <p className="configuration-note__diagnostics">
              <span>{t('Request ID')}</span>
              <code>{diagnostics.requestId}</code>
              {diagnostics.status && <span>HTTP {diagnostics.status}</span>}
            </p>
          )}
        </div>
      </div>
      <div className="configuration-note__actions">
        {state === 'not-configured' ? (
          <Button
            variant="ghost"
            className="text-button configuration-note__action"
            onClick={onSetup}
          >
            {t('Setup')}
          </Button>
        ) : (
          <Button
            variant="ghost"
            className="text-button configuration-note__action"
            disabled={checking}
            onClick={state === 'limited' ? onSetup : onCheck}
          >
            {t(
              checking
                ? 'Checking status…'
                : state === 'limited'
                  ? 'Check provider limits'
                  : 'Check again',
            )}
          </Button>
        )}
      </div>
    </section>
  );
}
