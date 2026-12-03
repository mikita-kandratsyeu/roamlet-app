import { useEffect, useState } from 'react';
import { getGitHubSession } from '../services/connectors/githubSession';
import { getGoogleCalendarSession } from '../services/connectors/googleCalendar';
import { getGoogleDriveSession } from '../services/connectors/googleDriveSession';

type SessionCount = { status: 'checking' | 'unavailable' } | { status: 'ready'; count: number };

export function useActiveConnectionCount(enabled: boolean): SessionCount {
  const [result, setResult] = useState<SessionCount>({ status: 'checking' });

  useEffect(() => {
    if (!enabled) {
      setResult((previous) => (previous.status === 'checking' ? previous : { status: 'checking' }));
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const deadline = setTimeout(() => {
      setResult({ status: 'unavailable' });
      controller.abort();
    }, 5_000);
    void Promise.all([
      getGitHubSession(signal),
      getGoogleDriveSession(signal),
      getGoogleCalendarSession(signal),
    ]).then(
      (sessions) => {
        clearTimeout(deadline);
        if (!signal.aborted) {
          setResult({
            status: 'ready',
            count: sessions.filter((session) => session.available && session.connected).length,
          });
        }
      },
      () => {
        clearTimeout(deadline);
        if (signal.aborted) return;
        setResult({ status: 'unavailable' });
        controller.abort();
      },
    );
    return () => {
      clearTimeout(deadline);
      controller.abort();
    };
  }, [enabled]);

  return enabled ? result : { status: 'unavailable' };
}
