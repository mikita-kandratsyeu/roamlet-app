import { useCallback, useEffect, useId, useRef } from 'react';
import { createElement, type MouseEvent } from 'react';
import { toast } from 'sonner';
import type { RoutingDiagnostics } from '../services/routing';
import i18n from '../i18n';

export interface RoutingNotification {
  success: () => void;
  error: (message: string, diagnostics?: RoutingDiagnostics) => void;
}

export function useRoutingToast(onRetry?: () => void, onCheckLimits?: () => void) {
  const id = useId();
  const current = useRef<AbortController | null>(null);
  const retry = useRef(onRetry);
  const checkLimits = useRef(onCheckLimits);
  const actionButton = (label: string, action: () => void) =>
    createElement(
      'button',
      {
        type: 'button',
        className: 'routing-toast-action',
        onClick: (event: MouseEvent<HTMLButtonElement>) => {
          event.preventDefault();
          action();
        },
      },
      label,
    );
  useEffect(() => {
    retry.current = onRetry;
  }, [onRetry]);
  useEffect(() => {
    checkLimits.current = onCheckLimits;
  }, [onCheckLimits]);
  useEffect(
    () => () => {
      current.current = null;
      toast.dismiss(id);
    },
    [id],
  );

  return useCallback(
    (controller: AbortController): RoutingNotification => {
      current.current = controller;
      let succeeded = false;
      toast.loading(i18n.t('Calculating route…'), {
        action: undefined,
        closeButton: false,
        dismissible: false,
        duration: Infinity,
        id,
      });
      controller.signal.addEventListener(
        'abort',
        () => {
          if (!succeeded && current.current === controller) toast.dismiss(id);
        },
        { once: true },
      );
      const active = () => !controller.signal.aborted && current.current === controller;
      return {
        success: () => {
          if (!active()) return;
          succeeded = true;
          toast.success(i18n.t('Route calculated.'), {
            id,
            duration: 6000,
            dismissible: true,
            closeButton: true,
          });
        },
        error: (message, diagnostics) => {
          if (!active()) return;
          toast.error(i18n.t('Routing error'), {
            id,
            description: createElement(
              'div',
              { className: 'routing-toast-content' },
              createElement('p', null, i18n.t(message)),
              diagnostics?.requestId &&
                createElement(
                  'p',
                  { className: 'mt-1 text-xs opacity-80' },
                  `${i18n.t('Request ID')}: ${diagnostics.requestId}${diagnostics.status ? ` · HTTP ${diagnostics.status}` : ''}`,
                ),
              retry.current && actionButton(i18n.t('Retry routing'), () => retry.current?.()),
              diagnostics?.requestId &&
                actionButton(i18n.t('Copy diagnostics'), async () => {
                  if (!navigator.clipboard?.writeText) {
                    toast.error(i18n.t('Clipboard is unavailable. Copy the request ID manually.'));
                    return;
                  }
                  try {
                    await navigator.clipboard.writeText(
                      [
                        `${i18n.t('Request ID')}: ${diagnostics.requestId}`,
                        diagnostics.status ? `HTTP ${diagnostics.status}` : '',
                        i18n.t(message),
                      ]
                        .filter(Boolean)
                        .join('\n'),
                    );
                    toast.success(i18n.t('Diagnostics copied'));
                  } catch {
                    toast.error(i18n.t('Clipboard is unavailable. Copy the request ID manually.'));
                  }
                }),
              diagnostics?.outcome === 'limited' &&
                actionButton(i18n.t('Check provider limits'), () => checkLimits.current?.()),
            ),
            duration: Infinity,
            dismissible: true,
            closeButton: true,
          });
        },
      };
    },
    [id],
  );
}
