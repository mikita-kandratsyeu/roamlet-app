import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Info, LoaderCircle, MapPin, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Coordinate } from '../domain/types';
import { usePlaceSearch } from '../hooks/usePlaceSearch';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';

export function PlaceSearch({
  onAdd,
  replacing,
}: {
  onAdd: (coordinate: Coordinate, label: string) => void;
  replacing: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const noticeId = `${id}-place-search`;
  const { query, state, changeQuery, submit } = usePlaceSearch((reason) => {
    if (reason === 'no-matches') {
      toast.info(t('No places found. Try adding a city or enter coordinates.'), { id: noticeId });
      return;
    }
    const message =
      reason === 'query'
        ? t('Enter a place name with at least two characters.')
        : reason === 'configuration'
          ? t(
              'Place search is not configured here. Choose a point on the map or enter coordinates.',
            )
          : t('Place search is unavailable. Try again or enter coordinates.');
    toast.error(message, { id: noticeId });
    if (reason === 'query') input.current?.focus();
  });
  const pending = state.status === 'pending';

  function updateQuery(value: string) {
    toast.dismiss(noticeId);
    changeQuery(value);
  }

  return (
    <form
      className="place-search"
      aria-labelledby={id}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || !query.trim()) return;
        toast.dismiss(noticeId);
        void submit();
      }}
    >
      <Label className="place-search-label" htmlFor={`${id}-query`} id={id}>
        {t('Search by place name')}
      </Label>
      <div className="place-search-row">
        <div className="place-search-field">
          <Input
            id={`${id}-query`}
            ref={input}
            value={query}
            maxLength={160}
            autoComplete="off"
            placeholder={t('City, address or landmark')}
            aria-describedby={`${id}-help`}
            aria-invalid={state.status === 'invalid-query'}
            onChange={(event) => updateQuery(event.target.value)}
          />
          {query && (
            <Button
              className="place-search-clear"
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('Clear search')}
              onClick={() => {
                updateQuery('');
                input.current?.focus();
              }}
            >
              <X size={16} aria-hidden="true" />
            </Button>
          )}
        </div>
        <Button type="submit" disabled={!query.trim()} aria-disabled={pending || undefined}>
          {pending ? (
            <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <Search size={16} aria-hidden="true" />
          )}
          {t('Search')}
        </Button>
      </div>
      <div role="status" className="sr-only">
        {pending
          ? t('Searching for places…')
          : state.status === 'done'
            ? t('Places found: {{count}}', { count: state.matches.length })
            : null}
      </div>
      {state.status === 'done' && (
        <div className="place-search-results">
          <p className="fine-print" id={`${id}-matches`}>
            {t('Place matches')}
          </p>
          {state.addressFallback && (
            <p className="place-search-provider fine-print" role="status">
              <Info size={14} aria-hidden="true" />
              {t('No exact address found. Showing broader place results.')}
            </p>
          )}
          <ul className="place-search-matches" aria-labelledby={`${id}-matches`}>
            {state.matches.map(({ label, coordinate }, index) => (
              <li key={`${index}:${label}`}>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={t(
                    replacing ? 'Replace stop with {{place}}' : 'Add {{place}} as a stop',
                    { place: label },
                  )}
                  onClick={() => {
                    updateQuery('');
                    input.current?.focus();
                    onAdd(coordinate, label);
                  }}
                >
                  <MapPin size={16} aria-hidden="true" />
                  <span>{label}</span>
                  {replacing ? (
                    <ArrowRight size={16} aria-hidden="true" />
                  ) : (
                    <Plus size={16} aria-hidden="true" />
                  )}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p id={`${id}-help`} className="place-search-provider fine-print">
        <Info size={14} aria-hidden="true" />
        {t('Only your search text is sent to HeiGIT Pelias.')}
      </p>
    </form>
  );
}
