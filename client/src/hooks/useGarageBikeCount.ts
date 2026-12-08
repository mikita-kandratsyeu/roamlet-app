import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { countGarageBikes } from '../domain/storage';

type GarageBikeCount = { status: 'checking' | 'unavailable' } | { status: 'ready'; count: number };

export function useGarageBikeCount(active: boolean): GarageBikeCount {
  const [result, setResult] = useState<GarageBikeCount>({ status: 'checking' });

  useEffect(() => {
    setResult({ status: 'checking' });
    if (!active) return;
    const subscription = liveQuery(countGarageBikes).subscribe({
      next: (count) => setResult({ status: 'ready', count }),
      error: () => setResult({ status: 'unavailable' }),
    });
    return () => subscription.unsubscribe();
  }, [active]);

  return result;
}