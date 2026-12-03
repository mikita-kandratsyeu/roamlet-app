import { useId, useRef, useState } from 'react';
import {
  BotMessageSquare,
  Check,
  LoaderCircle,
  RotateCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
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
import { Button } from './ui/button';
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group';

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
  current,
  onTitle,
  onCaption,
  onDesign,
}: {
  connection: AiConnectionState;
  online: boolean;
  facts: Omit<SocialFacts, 'tone'>;
  current: Pick<SocialSuggestion, 'title' | 'caption' | 'template' | 'accent'> & {
    metrics: Record<SocialMetric, boolean>;
  };
  onTitle: (title: string) => void;
  onCaption: (caption: string) => void;
  onDesign: (design: Pick<SocialSuggestion, 'template' | 'accent' | 'metrics'>) => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const generateButton = useRef<HTMLButtonElement>(null);
  const [tone, setTone] = useState<SocialTone>('informative');
  const { state, run, reset } = useAiRequest<SocialSuggestion>();
  const busy = state.status === 'pending';
  const result = state.status === 'done' ? state.result : null;
  const titleApplied = result?.title === current.title;
  const captionApplied = result?.caption === current.caption;
  const designApplied = Boolean(
    result &&
    result.template === current.template &&
    result.accent === current.accent &&
    Object.entries(current.metrics).every(
      ([metric, selected]) =>
        result.metrics.some((key) => key === metric) === (Object.hasOwn(facts, metric) && selected),
    ),
  );
  const allApplied = titleApplied && captionApplied && designApplied;
  const provider = AI_PROVIDERS[connection.provider].label;
  const generate = () => {
    if (!online || busy) return;
    const language = i18n.resolvedLanguage === 'ru' ? 'ru' : 'en';
    void run((signal) =>
      requestAi(connection, { action: 'social', language, facts: { ...facts, tone } }, signal),
    );
  };

  return (
    <section className="social-ai-panel" aria-labelledby={`${id}-title`}>
      <div className="social-ai-heading">
        <span className="social-ai-icon" aria-hidden="true">
          <BotMessageSquare size={18} />
        </span>
        <div>
          <h4 id={`${id}-title`} className="font-semibold">
            {t('AI suggestions for social media')}
          </h4>
          <p className="muted export-copy">
            {t('Get a title, caption and design for your route card.')}
          </p>
        </div>
      </div>
      <div className="grid gap-2">
        <span id={`${id}-tone`} className="text-sm font-medium">
          {t('Caption tone')}
        </span>
        <ToggleGroup
          type="single"
          className="social-ai-tones"
          aria-labelledby={`${id}-tone`}
          disabled={busy}
          value={tone}
          onValueChange={(value) => {
            if (value === 'informative' || value === 'inspiring') setTone(value);
          }}
        >
          {tones.map(({ value, label }) => (
            <ToggleGroupItem key={value} value={value}>
              {t(label)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <details className="social-ai-privacy">
        <summary>
          <ShieldCheck size={16} aria-hidden="true" />
          {t('Data sent to {{provider}}', { provider })}
        </summary>
        <p className="muted export-copy">
          {t(
            'Sends only your activity, selected format and tone, and available route statistics to {{provider}}. No names, notes, track, stops or dates are sent.',
            { provider },
          )}
        </p>
      </details>
      <div className="social-ai-actions">
        <Button
          ref={generateButton}
          variant={result ? 'outline' : 'default'}
          disabled={!online && !busy}
          aria-disabled={busy || undefined}
          aria-describedby={online ? undefined : `${id}-offline`}
          onClick={generate}
        >
          {busy ? (
            <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />
          ) : result || state.status === 'error' ? (
            <RotateCw aria-hidden="true" />
          ) : (
            <BotMessageSquare aria-hidden="true" />
          )}
          {t(
            busy
              ? 'Preparing AI suggestions…'
              : result
                ? 'Generate another'
                : state.status === 'error'
                  ? 'Retry'
                  : 'Suggest with AI',
          )}
        </Button>
        {busy && (
          <Button
            variant="outline"
            onClick={() => {
              reset();
              generateButton.current?.focus();
            }}
          >
            {t('Cancel')}
          </Button>
        )}
      </div>
      {!online && (
        <p className="muted export-copy" id={`${id}-offline`}>
          {t('An internet connection is required to use the AI assistant.')}
        </p>
      )}
      <p className="sr-only" role="status">
        {busy
          ? t('Preparing AI suggestions…')
          : allApplied
            ? t('All suggestions applied.')
            : result
              ? t('AI suggestions ready.')
              : ''}
      </p>
      {state.status === 'error' && (
        <p className="social-ai-error" role="alert">
          <TriangleAlert size={16} aria-hidden="true" />
          {t(state.message)}
        </p>
      )}
      {result && (
        <div className="social-ai-results">
          <h5 className="font-semibold">{t('Review suggestions')}</h5>
          <div className="social-ai-result">
            <p className="social-ai-result-label">{t('Image title')}</p>
            <p className="text-sm font-semibold">{result.title}</p>
            <ApplyButton
              label="Apply title"
              item="Image title"
              applied={titleApplied}
              onApply={() => onTitle(result.title)}
            />
          </div>
          <div className="social-ai-result">
            <p className="social-ai-result-label">{t('Publication caption')}</p>
            <p className="whitespace-pre-wrap text-sm">{result.caption}</p>
            <ApplyButton
              label="Apply caption"
              item="Publication caption"
              applied={captionApplied}
              onApply={() => onCaption(result.caption)}
            />
          </div>
          <div className="social-ai-result">
            <p className="social-ai-result-label">{t('Image design')}</p>
            <div className="social-ai-design text-sm">
              <span className="font-medium">{t(socialTemplateLabels[result.template])}</span>
              <span className="flex items-center gap-2">
                <span
                  className={`route-card-swatch route-card-swatch-${result.accent} shrink-0`}
                  aria-hidden="true"
                />
                {t(socialAccentLabels[result.accent])}
              </span>
            </div>
            {result.metrics.length > 0 && (
              <ul className="social-ai-metrics" aria-label={t('Show on image')}>
                {result.metrics.map((metric) => (
                  <li key={metric}>{t(metricLabels[metric])}</li>
                ))}
              </ul>
            )}
            <ApplyButton
              label="Apply design"
              item="Image design"
              applied={designApplied}
              onApply={() => onDesign(result)}
            />
          </div>
          <Button
            variant="secondary"
            aria-disabled={allApplied || undefined}
            onClick={() => {
              if (allApplied) return;
              if (!titleApplied) onTitle(result.title);
              if (!captionApplied) onCaption(result.caption);
              if (!designApplied) onDesign(result);
            }}
          >
            {allApplied && <Check aria-hidden="true" />}
            {t(allApplied ? 'All suggestions applied.' : 'Apply all suggestions')}
          </Button>
        </div>
      )}
    </section>
  );
}

function ApplyButton({
  label,
  item,
  applied,
  onApply,
}: {
  label: 'Apply title' | 'Apply caption' | 'Apply design';
  item: 'Image title' | 'Publication caption' | 'Image design';
  applied: boolean;
  onApply: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      variant={applied ? 'ghost' : 'outline'}
      className="justify-self-start"
      aria-disabled={applied || undefined}
      aria-label={applied ? t('Applied: {{item}}', { item: t(item) }) : undefined}
      onClick={() => {
        if (!applied) onApply();
      }}
    >
      {applied && <Check aria-hidden="true" />}
      {t(applied ? 'Applied' : label)}
    </Button>
  );
}
