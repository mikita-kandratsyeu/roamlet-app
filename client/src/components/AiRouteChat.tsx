import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowUp,
  Bot,
  ChevronDown,
  MapPin,
  Maximize2,
  Minimize2,
  Route,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { CHAT_QUESTION_LIMIT } from '../../../shared/ai-chat.mjs';
import { buildAiRouteContext, type AiReviewTiming } from '../domain/aiReview';
import type { Coordinate, PlannedRoute, Waypoint } from '../domain/types';
import { useAiRouteChat } from '../hooks/useAiRouteChat';
import { translateMessage } from '../i18n';
import {
  AI_PROVIDERS,
  type AiChatTarget,
  type AiConnectionState,
} from '../services/connectors/aiAssistant';
import { AiRouteSummaryPreview } from './AiRouteReview';
import { Dialog } from './Dialog';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import './AiRouteChat.css';

const CHAT_ERROR_TOAST = 'route-chat-error';

export function AiRouteChat({
  connection,
  route,
  waypoints,
  timing,
  stopsMinutes,
  online,
  open,
  onClose,
  onClearMap,
  onShowOnMap,
}: {
  connection: AiConnectionState;
  route: PlannedRoute | null;
  waypoints: readonly Waypoint[];
  timing: AiReviewTiming | null;
  stopsMinutes: number;
  online: boolean;
  open: boolean;
  onClose: () => void;
  onClearMap: () => void;
  onShowOnMap: (segments: Coordinate[][]) => void;
}) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const cancelClear = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const context = useMemo(
    () => (route ? buildAiRouteContext(route, waypoints, timing, stopsMinutes) : null),
    [route, waypoints, timing, stopsMinutes],
  );
  const summary = context?.summary;
  const chat = useAiRouteChat(
    connection,
    route,
    summary,
    i18n.resolvedLanguage === 'ru' ? 'ru' : 'en',
    online,
  );
  const provider = AI_PROVIDERS[connection.provider].label;

  useEffect(() => {
    if (open) heading.current?.focus({ preventScroll: true });
  }, [open]);
  const { turns, pending } = chat;
  const error = !chat.stale && chat.state.status === 'error' ? chat.state : null;
  useEffect(() => {
    if (error)
      toast.error(translateMessage(error.message), { id: CHAT_ERROR_TOAST, position: 'top-right' });
    return () => {
      toast.dismiss(CHAT_ERROR_TOAST);
    };
  }, [error]);
  useEffect(() => {
    const list = scroll.current;
    if (open && list) list.scrollTop = list.scrollHeight;
  }, [open, pending, turns]);

  function canShow(target: AiChatTarget) {
    return (
      online &&
      !chat.stale &&
      (target === 'largest-climb'
        ? Boolean(context?.largestClimb)
        : Boolean(context?.longestStageSegments?.length))
    );
  }

  function show(target: AiChatTarget) {
    if (!route || !canShow(target)) return;
    const segments =
      target === 'largest-climb' ? context?.largestClimb?.geometry : context?.longestStageSegments;
    if (segments?.length) {
      setExpanded(false);
      onShowOnMap(segments);
    }
  }

  const canCompose = Boolean(summary && online && !chat.stale && !pending);
  const disclosure = t(
    'Sending shares your message, the previous exchange and the route summary with {{provider}}. Avoid personal details. Verify AI advice independently.',
    { provider },
  );
  function clear() {
    chat.refresh();
    onClearMap();
  }
  function close() {
    setExpanded(false);
    onClose();
  }
  return (
    <aside
      id="ai-route-chat"
      className="route-chat"
      aria-labelledby="route-chat-heading"
      hidden={!open}
      data-expanded={expanded}
    >
      <header className="route-chat-header mobile-sheet-header">
        <span className="route-chat-avatar" aria-hidden="true">
          <Bot size={19} />
        </span>
        <div className="route-chat-title">
          <h2 ref={heading} id="route-chat-heading" tabIndex={-1} aria-label={t('Route chat')}>
            <span className="route-chat-desktop-title">{t('Route chat')}</span>
            <Button
              className="mobile-sheet-toggle route-chat-mobile-toggle"
              type="button"
              variant="ghost"
              aria-label={t('Collapse route chat')}
              onClick={close}
            >
              <span className="sheet-identity">
                <strong>{t('Route chat')}</strong>
                <small>{provider}</small>
              </span>
              <span className="mobile-sheet-collapse-icon" aria-hidden="true">
                <ChevronDown size={18} />
              </span>
            </Button>
          </h2>
          <span>
            {provider} · {t('AI assistant')}
          </span>
        </div>
        <Button
          className="route-chat-expand mobile-sheet-resize icon-button"
          type="button"
          variant="ghost"
          size="icon"
          aria-pressed={expanded}
          aria-label={t(expanded ? 'Restore route chat view' : 'Expand route chat')}
          title={t(expanded ? 'Restore route chat view' : 'Expand route chat')}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? (
            <Minimize2 size={18} aria-hidden="true" />
          ) : (
            <Maximize2 size={18} aria-hidden="true" />
          )}
        </Button>
        <Button
          className="mobile-sheet-resize"
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('Clear chat')}
          title={t('Clear chat')}
          disabled={!turns.length && !chat.draft && !chat.stale}
          onClick={() => setConfirmClear(true)}
        >
          <Trash2 aria-hidden="true" />
        </Button>
        <Button
          className="route-chat-desktop-close"
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('Collapse route chat')}
          onClick={close}
        >
          <X aria-hidden="true" />
        </Button>
      </header>
      {summary && (
        <details className="route-chat-context">
          <summary>
            <Route size={16} aria-hidden="true" />
            {t('Route context')}
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <div className="route-chat-context-body">
            <AiRouteSummaryPreview summary={summary} />
          </div>
        </details>
      )}
      <div
        className="route-chat-scroll"
        ref={scroll}
        tabIndex={0}
        role="region"
        aria-label={t('Route chat messages')}
      >
        {!summary && <p>{t('Prepare a current route to use route chat.')}</p>}
        {summary && !turns.length && !pending && !chat.stale && (
          <div className="route-chat-suggestions">
            <p>{t('What would you like to know about this route?')}</p>
            {[
              t('How much extra time should I allow?'),
              t('Where is the largest sustained climb?'),
            ].map((question) => (
              <Button
                key={question}
                variant="outline"
                type="button"
                disabled={!canCompose}
                onClick={() => {
                  chat.setDraft(question);
                  input.current?.focus();
                }}
              >
                {question}
              </Button>
            ))}
          </div>
        )}
        <div role="log" aria-label={t('Route chat conversation')}>
          {turns.map(({ question, answer }, index) => (
            <div className="route-chat-turn" key={index}>
              <p className="route-chat-question">
                <span className="sr-only">{t('Your question')}: </span>
                {question}
              </p>
              <div className="route-chat-reply">
                <span className="route-chat-avatar" aria-hidden="true">
                  <Bot size={16} />
                </span>
                <p className="route-chat-answer">
                  <span className="sr-only">{t('AI assistant')}: </span>
                  {answer.text}
                </p>
              </div>
              {answer.target && canShow(answer.target) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => answer.target && show(answer.target)}
                >
                  <MapPin aria-hidden="true" />
                  {t('Show on map')}
                </Button>
              )}
            </div>
          ))}
        </div>
        {pending && (
          <div role="status" className="route-chat-turn">
            <p className="route-chat-question">{chat.draft.trim()}</p>
            <div className="route-chat-reply">
              <span className="route-chat-avatar" aria-hidden="true">
                <Bot size={16} />
              </span>
              <p className="route-chat-answer">{t('AI is replying…')}</p>
            </div>
          </div>
        )}
      </div>
      <form
        className="route-chat-compose"
        onSubmit={(event) => {
          event.preventDefault();
          chat.send();
        }}
      >
        {!online && (
          <p role="status">{t('An internet connection is required to use the AI assistant.')}</p>
        )}
        {chat.stale && (
          <div role="status">
            <p>
              {t('The route context changed. Start a new conversation to use the current route.')}
            </p>
            <Button type="button" variant="outline" onClick={clear} disabled={!summary}>
              {t('Update route context')}
            </Button>
          </div>
        )}
        <div className="route-chat-composer">
          <Textarea
            ref={input}
            rows={1}
            aria-label={t('Your question')}
            aria-describedby="route-chat-disclosure"
            placeholder={t('Ask about this route…')}
            maxLength={CHAT_QUESTION_LIMIT}
            value={chat.draft}
            onChange={(event) => chat.setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (!event.repeat) event.currentTarget.form?.requestSubmit();
            }}
            disabled={!canCompose}
          />
          {pending ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t('Stop response')}
              title={t('Stop response')}
              onClick={chat.stop}
            >
              <Square aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              aria-label={error ? t('Try again') : t('Send to {{provider}}', { provider })}
              title={error ? t('Try again') : t('Send to {{provider}}', { provider })}
              disabled={!canCompose || !chat.draft.trim()}
            >
              <ArrowUp aria-hidden="true" />
            </Button>
          )}
        </div>
        <details className="route-chat-privacy">
          <summary>{t('Sent to {{provider}} · Privacy and limits', { provider })}</summary>
          <small>{disclosure}</small>
        </details>
        <span className="sr-only" id="route-chat-disclosure">
          {disclosure}
        </span>
      </form>
      {open && confirmClear && (
        <Dialog
          title={t('Clear chat?')}
          description={t(
            'This removes the conversation and draft from this tab. The route will not change.',
          )}
          compact
          initialFocusRef={cancelClear}
          returnFocusRef={heading}
          onClose={() => setConfirmClear(false)}
          footer={
            <div className="button-row dialog-actions">
              <Button ref={cancelClear} variant="outline" onClick={() => setConfirmClear(false)}>
                {t('Cancel')}
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  clear();
                  setConfirmClear(false);
                }}
              >
                {t('Clear chat')}
              </Button>
            </div>
          }
        >
          {null}
        </Dialog>
      )}
    </aside>
  );
}
