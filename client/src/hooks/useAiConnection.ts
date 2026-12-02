import { useEffect, useRef, useState } from 'react';
import {
  aiErrorMessage,
  hasRememberedAiHint,
  restoreAiConnection,
  type AiConnectionState,
} from '../services/connectors/aiAssistant';

export function useAiConnection(online: boolean) {
  const [connection, setConnection] = useState<AiConnectionState | null>(null);
  const [restoring, setRestoring] = useState(hasRememberedAiHint);
  const [restoreError, setRestoreError] = useState<ReturnType<typeof aiErrorMessage> | null>(null);
  const restore = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!restoring || !online) return;
    const controller = new AbortController();
    restore.current = controller;
    void restoreAiConnection(controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setConnection(result);
        setRestoreError(null);
        setRestoring(false);
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setRestoreError(aiErrorMessage(error));
      },
    );
    return () => controller.abort();
  }, [online, restoring]);

  const expiresAt = connection && 'expiresAt' in connection ? connection.expiresAt : null;
  useEffect(() => {
    if (expiresAt === null) return;
    const timer = setTimeout(
      () => {
        setConnection((current) =>
          current && 'expiresAt' in current && current.expiresAt <= Date.now() ? null : current,
        );
      },
      Math.max(0, expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [expiresAt]);

  function changeConnection(next: AiConnectionState | null) {
    restore.current?.abort();
    setRestoring(false);
    setRestoreError(null);
    setConnection(next);
  }

  return { connection, changeConnection, restoreError };
}
