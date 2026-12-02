import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, MapPin, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { resolveAiRoutePlan, type NamedRoutePlan } from '../domain/aiRoutePlan';
import type { Waypoint } from '../domain/types';
import { useAiRequest } from '../hooks/useAiRequest';
import { formatNumber } from '../i18n';
import { findAiChatPlaces, type AiConnectionState } from '../services/connectors/aiAssistant';
import { Button } from './ui/button';

export function AiNamedRouteProposal({
  connection,
  plan,
  points,
  hidden,
  headingRef,
  onPreview,
  onClose,
}: {
  connection: AiConnectionState;
  plan: NamedRoutePlan;
  points: readonly Waypoint[];
  hidden: boolean;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  onPreview: (points: Waypoint[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const toastId = useId();
  const [choices, setChoices] = useState<Record<number, string>>({});
  const matchesHeading = useRef<HTMLParagraphElement>(null);
  const { state, run } = useAiRequest<Awaited<ReturnType<typeof findAiChatPlaces>>>();
  const names = plan.places.map(({ name, city }) => (city ? `${name}, ${city}` : name));
  const results = state.status === 'done' ? state.result : undefined;
  const selected = results?.map((matches, index) =>
    choices[index] ? matches[Number(choices[index])] : undefined,
  );
  const error = state.status === 'error' ? state.message : null;

  useEffect(() => {
    if (error) toast.error(t(error), { id: toastId, position: 'top-right' });
    return () => {
      toast.dismiss(toastId);
    };
  }, [error, t, toastId]);
  useEffect(() => {
    if (results && !hidden) matchesHeading.current?.focus({ preventScroll: true });
  }, [results, hidden]);

  function preview() {
    if (!selected || !selected.every((stop) => stop !== undefined)) return;
    const proposal = resolveAiRoutePlan(plan.ids, points, plan.coordinates, selected);
    if (!proposal) {
      toast.error(t('The selected places could not be added to this route.'));
      return;
    }
    onPreview(proposal);
  }

  return (
    <section
      className="route-chat-proposal route-chat-preview-controls route-chat-place-proposal"
      aria-label={t('Places to find')}
      hidden={hidden}
    >
      <header className="route-chat-place-header">
        <h3 ref={headingRef} tabIndex={-1}>
          <Search size={16} aria-hidden="true" />
          {t('Places to find')}
        </h3>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('Hide place selection')}
          title={t('Hide place selection')}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      </header>
      {!results ? (
        <>
          <ol>
            {names.map((name, index) => (
              <li key={index}>{name}</li>
            ))}
          </ol>
          <p>{t('Search sends only the listed names to OpenRouteService.')}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={state.status === 'pending'}
            onClick={() => void run((signal) => findAiChatPlaces(connection, names, signal))}
          >
            {state.status === 'pending' ? t('Searching for places…') : t('Find places')}
          </Button>
        </>
      ) : (
        <>
          <p ref={matchesHeading} tabIndex={-1} aria-live="polite">
            {t('Places selected: {{selected}} of {{total}}', {
              selected: formatNumber(selected?.filter(Boolean).length ?? 0),
              total: formatNumber(names.length),
            })}
          </p>
          <div className="route-chat-place-results">
            {results.map((matches, index) =>
              matches.length ? (
                <label key={index}>
                  <span className="route-chat-place-label">
                    <span aria-hidden="true">{formatNumber(index + 1)}</span>
                    {names[index]}
                  </span>
                  <span className="route-chat-place-select">
                    <select
                      value={choices[index] ?? ''}
                      onChange={(event) => {
                        const value = event.target.value;
                        setChoices((current) => ({ ...current, [index]: value }));
                      }}
                    >
                      <option value="">{t('Choose a place')}</option>
                      {matches.map(({ label }, match) => (
                        <option key={match} value={match}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={16} aria-hidden="true" />
                  </span>
                </label>
              ) : (
                <p key={index} role="status">
                  {t(
                    'No matches for {{place}}. Add a city or enter coordinates in a new message.',
                    {
                      place: names[index],
                    },
                  )}
                </p>
              ),
            )}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!selected?.every(Boolean)}
            onClick={preview}
          >
            <MapPin aria-hidden="true" />
            {t('Preview stops on map')}
          </Button>
          <p>
            <a href="https://openrouteservice.org/" target="_blank" rel="noreferrer">
              OpenRouteService · HeiGIT
            </a>{' '}
            ·{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              © OpenStreetMap
            </a>
          </p>
        </>
      )}
    </section>
  );
}
