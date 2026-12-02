import { useEffect, useRef, useState } from 'react';
import { aiErrorMessage } from '../services/connectors/aiAssistant';

type RequestState<T> =
  | { status: 'idle' | 'pending' }
  | { status: 'error'; message: ReturnType<typeof aiErrorMessage> }
  | { status: 'done'; result: T };

export function useAiRequest<T>() {
  const pending = useRef<AbortController | null>(null);
  const [state, setState] = useState<RequestState<T>>({ status: 'idle' });
  function cancel() {
    const controller = pending.current;
    pending.current = null;
    controller?.abort();
  }
  useEffect(() => cancel, []);

  async function run(task: (signal: AbortSignal) => Promise<T>, onSuccess?: (result: T) => void) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setState({ status: 'pending' });
    try {
      const result = await task(controller.signal);
      if (pending.current !== controller) return;
      setState({ status: 'done', result });
      onSuccess?.(result);
    } catch (error) {
      if (pending.current !== controller) return;
      setState({ status: 'error', message: aiErrorMessage(error) });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  function reset() {
    cancel();
    setState({ status: 'idle' });
  }

  return { state, run, cancel, reset };
}
