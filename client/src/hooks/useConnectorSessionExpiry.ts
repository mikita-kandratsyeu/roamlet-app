import { useEffect, useRef } from 'react';

export function useConnectorSessionExpiry(
  enabled: boolean,
  connected: boolean,
  expiresAt: number | undefined,
  onExpire: () => void,
) {
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (!enabled || !connected || expiresAt === undefined) return;
    const timer = setTimeout(
      () => {
        onExpireRef.current();
      },
      Math.min(2_147_483_647, Math.max(0, expiresAt - Date.now())),
    );
    return () => clearTimeout(timer);
  }, [enabled, connected, expiresAt]);
}
