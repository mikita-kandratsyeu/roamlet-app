import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin, Search } from 'lucide-react';
import { toast } from 'sonner';
import { resolveAiRoutePlan, type NamedRoutePlan } from '../domain/aiRoutePlan';
import type { Waypoint } from '../domain/types';
import { useAiRequest } from '../hooks/useAiRequest';
import { findAiChatPlaces, type AiConnectionState } from '../services/connectors/aiAssistant';
import { Button } from './ui/button';

export function AiNamedRouteProposal({
  connection,
  plan,
  points,
  active,
  onPreview,
  onDismiss,
  onReview,
}: {
  connection: AiConnectionState;
  plan: NamedRoutePlan;
  points: readonly Waypoint[];
  active?: Waypoint[];
  onPreview: (points: Waypoint[]) => void;
  onDismiss: () => void;
  onReview: () => void;
}) {
  const { t } = useTranslation();
  const toastId = useId();
  const [choices, setChoices] = useState<Record<number, string>>({});
  const matchesHeading = useRef<HTMLParagraphElement>(null);
  const [previousPreview, setPreviousPreview] = useState<Waypoint[] | null>(null);
  const { state, run } = useAiRequest<Awaited<ReturnType<typeof findAiChatPlaces>>>();
  const names = plan.places.map(({ name, city }) => (city ? `${name}, ${city}` : name));
  const ownPreview = Boolean(previousPreview && active === previousPreview);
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
    if (results) matchesHeading.current?.focus({ preventScroll: true });
  }, [results]);

  function preview() {
    if (ownPreview) {
      onReview();
      return;
    }
    if (!selected || !selected.every((stop) => stop !== undefined)) return;
    const proposal = resolveAiRoutePlan(plan.ids, points, plan.coordinates, selected);
    if (!proposal) {
      toast.error(t('The selected places could not be added to this route.'));
      return;
    }
    setPreviousPreview(proposal);
    onPreview(proposal);
  }

  return (
    <section
      className="route-chat-proposal route-chat-place-proposal"
      aria-label={t('Places to find')}
      data-active={ownPreview}
    >
      <h3>
        <Search size={16} aria-hidden="true" />
        {t('Places to find')}
      </h3>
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
          <p ref={matchesHeading} tabIndex={-1}>
            {t('Choose a match for each stop.')}
          </p>
          {results.map((matches, index) =>
            matches.length ? (
              <label key={index}>
                <span>{names[index]}</span>
                <select
                  value={choices[index] ?? ''}
                  onChange={(event) => {
                    if (ownPreview) onDismiss();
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
              </label>
            ) : (
              <p key={index} role="status">
                {t('No matches for {{place}}. Add a city or enter coordinates in a new message.', {
                  place: names[index],
                })}
              </p>
            ),
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!selected?.every(Boolean)}
            onClick={preview}
          >
            <MapPin aria-hidden="true" />
            {ownPreview ? t('Review changes') : t('Preview stops on map')}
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
