import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { listRoutes } from '../domain/storage';

type SavedRouteCount = { status: 'checking' | 'unavailable' } | { status: 'ready'; count: number };

export function useSavedRouteCount(active: boolean): SavedRouteCount {
  const [result, setResult] = useState<SavedRouteCount>({ status: 'checking' });

  useEffect(() => {
    setResult({ status: 'checking' });
    if (!active) return;
    const subscription = liveQuery(async () => (await listRoutes()).length).subscribe({
      next: (count) => setResult({ status: 'ready', count }),
      error: () => setResult({ status: 'unavailable' }),
    });
    return () => subscription.unsubscribe();
  }, [active]);

  return result;
}
