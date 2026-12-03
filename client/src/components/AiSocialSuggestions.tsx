import { useId, useState } from 'react';
import { BotMessageSquare, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  SocialFacts,
  SocialMetric,
  SocialSuggestion,
  SocialTone,
} from '../../../shared/ai-social.mjs';
import { socialAccentLabels, socialTemplateLabels } from '../domain/socialExport';
import { useAiRequest } from '../hooks/useAiRequest';
import {
  AI_PROVIDERS,
  requestAi,
  type AiConnectionState,
} from '../services/connectors/aiAssistant';
import { Notification } from './Notification';
import { PlannerChoice } from './PlannerChoice';
import { Button } from './ui/button';

const tones = [
  { value: 'informative', label: 'Informative' },
  { value: 'inspiring', label: 'Inspiring' },
] as const;
const metricLabels = {
  distanceMetres: 'Distance',
  durationSeconds: 'Original time estimate',
  ascentMetres: 'Elevation gain',
} as const satisfies Record<SocialMetric, string>;

export function AiSocialSuggestions({
  connection,
  online,
  facts,
  onTitle,
  onCaption,
  onDesign,
}: {
  connection: AiConnectionState;
  online: boolean;
  facts: Omit<SocialFacts, 'tone'>;
  onTitle: (title: string) => void;
  onCaption: (caption: string) => void;
  onDesign: (design: Pick<SocialSuggestion, 'template' | 'accent' | 'metrics'>) => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [tone, setTone] = useState<SocialTone>('informative');
  const { state, run, reset } = useAiRequest<SocialSuggestion>();
  const busy = state.status === 'pending';
  const result = state.status === 'done' ? state.result : null;
  return (
    <section className="grid min-w-0 gap-3 rounded-lg border p-3" aria-labelledby={`${id}-title`}>
      <h4 id={`${id}-title`} className="font-semibold">
        {t('AI suggestions for social media')}
      </h4>
      <p id={`${id}-privacy`} className="muted export-copy">
        {t(
          'Sends only your activity, selected format and tone, and available route statistics to {{provider}}. No names, notes, track, stops or dates are sent.',
          { provider: AI_PROVIDERS[connection.provider].label },
        )}
      </p>
      <PlannerChoice
        label={t('Caption tone')}
        value={tone}
        options={tones}
        onChange={(value) => {
          reset();
          setTone(value);
        }}
      />
      {!online && (
        <p className="muted export-copy" id={`${id}-offline`}>
          {t('An internet connection is required to use the AI assistant.')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!online || busy}
          aria-describedby={`${id}-privacy${online ? '' : ` ${id}-offline`}`}
          onClick={() => {
            if (!online) return;
            const language = i18n.resolvedLanguage === 'ru' ? 'ru' : 'en';
            void run((signal) =>
              requestAi(
                connection,
                { action: 'social', language, facts: { ...facts, tone } },
                signal,
              ),
            );
          }}
        >
          {busy ? (
            <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <BotMessageSquare aria-hidden="true" />
          )}
          {t('Suggest with AI')}
        </Button>
        {busy && (
          <Button type="button" variant="ghost" onClick={reset}>
            {t('Cancel')}
          </Button>
        )}
      </div>
      <p className="sr-only" role="status">
        {busy ? t('Preparing AI suggestions…') : result ? t('AI suggestions ready.') : ''}
      </p>
      {state.status === 'error' && (
        <Notification
          title={t('AI suggestions for social media')}
          message={t(state.message)}
          variant="error"
        />
      )}
      {result && (
        <div className="grid min-w-0 gap-3 wrap-anywhere">
          <div className="grid gap-1">
            <p className="text-sm font-semibold">{result.title}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="justify-self-start"
              onClick={() => onTitle(result.title)}
            >
              {t('Apply title')}
            </Button>
          </div>
          <div className="grid gap-1">
            <p className="whitespace-pre-wrap text-sm">{result.caption}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="justify-self-start"
              onClick={() => onCaption(result.caption)}
            >
              {t('Apply caption')}
            </Button>
          </div>
          <div className="grid gap-1">
            <p className="text-sm">
              {t(socialTemplateLabels[result.template])} · {t(socialAccentLabels[result.accent])}
            </p>
            {result.metrics.length > 0 && (
              <p className="muted export-copy">
                {result.metrics.map((metric) => t(metricLabels[metric])).join(' · ')}
              </p>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="justify-self-start"
              onClick={() => onDesign(result)}
            >
              {t('Apply design')}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
