import { useEffect, useRef, useState } from 'react';
import { validPlaceQuery } from '../../../shared/ai-chat.mjs';
import type { LocatedStop } from '../domain/aiRoutePlan';
import { searchPlaces } from '../services/placeSearch';

type SearchState =
  | { status: 'idle' | 'pending' }
  | { status: 'done'; matches: LocatedStop[]; addressFallback: boolean }
  | { status: 'invalid-query' };

export function usePlaceSearch(
  onNotice: (reason: 'query' | 'configuration' | 'provider' | 'no-matches') => void,
) {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  function changeQuery(value: string) {
    request.current?.abort();
    request.current = null;
    setQuery(value);
    setState({ status: 'idle' });
  }

  async function submit() {
    if (request.current) return;
    const value = query.trim();
    if (!validPlaceQuery(value)) {
      setState({ status: 'invalid-query' });
      onNotice('query');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setState({ status: 'pending' });
    try {
      const result = await searchPlaces(value, controller.signal);
      if (controller.signal.aborted) return;
      if (result.matches.length) setState({ status: 'done', ...result });
      else {
        setState({ status: 'idle' });
        onNotice('no-matches');
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setState({ status: 'idle' });
        onNotice(
          error instanceof Error && error.message === 'places-not-configured'
            ? 'configuration'
            : 'provider',
        );
      }
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  return { query, state, changeQuery, submit };
}
