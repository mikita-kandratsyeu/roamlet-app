import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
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
  const { query, state, changeQuery, submit } = usePlaceSearch();
  return (
    <form
      className="place-search"
      aria-labelledby={id}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Label htmlFor={`${id}-query`} id={id}>
        {t('Search by place name')}
      </Label>
      <div className="place-search-row">
        <Input
          id={`${id}-query`}
          ref={input}
          value={query}
          maxLength={160}
          autoComplete="off"
          aria-describedby={`${id}-help`}
          aria-invalid={state.status === 'error' && state.reason === 'query'}
          onChange={(event) => changeQuery(event.target.value)}
        />
        <Button
          type="submit"
          variant="outline"
          disabled={!query.trim() || state.status === 'pending'}
        >
          <Search size={16} aria-hidden="true" />
          {t('Search')}
        </Button>
      </div>
      <p id={`${id}-help`} className="fine-print">
        {t('Only the text you search for is sent to OpenRouteService.')}
      </p>
      {state.status === 'pending' && <p role="status">{t('Searching for places…')}</p>}
      {state.status === 'error' && (
        <p role="alert" className="fine-print">
          {state.reason === 'query'
            ? t('Enter a place name with at least two characters.')
            : state.reason === 'configuration'
              ? t(
                  'Place search is not configured here. Choose a point on the map or enter coordinates.',
                )
              : t('Place search is unavailable. Try again or enter coordinates.')}
        </p>
      )}
      {state.status === 'done' &&
        (state.matches.length ? (
          <ul className="place-search-matches" aria-label={t('Place matches')}>
            {state.matches.map(({ label, coordinate }, index) => (
              <li key={`${index}:${label}`}>
                <Button
                  type="button"
                  variant="outline"
                  aria-label={t(
                    replacing ? 'Replace stop with {{place}}' : 'Add {{place}} as a stop',
                    { place: label },
                  )}
                  onClick={() => {
                    changeQuery('');
                    input.current?.focus();
                    onAdd(coordinate, label);
                  }}
                >
                  {label}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">{t('No places found. Try adding a city or enter coordinates.')}</p>
        ))}
    </form>
  );
}
