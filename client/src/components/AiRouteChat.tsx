import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownToLine, ArrowUpFromLine, MapPin, X } from 'lucide-react';
import { CHAT_QUESTION_LIMIT } from '../../../shared/ai-chat.mjs';
import { buildAiRouteContext, type AiReviewTiming } from '../domain/aiReview';
import type { Coordinate, PlannedRoute, Waypoint } from '../domain/types';
import { useAiRouteChat } from '../hooks/useAiRouteChat';
import {
  AI_PROVIDERS,
  type AiChatTarget,
  type AiConnectionState,
} from '../services/connectors/aiAssistant';
import { AiRouteSummaryPreview } from './AiRouteReview';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import './AiRouteChat.css';

export function AiRouteChat({
  connection,
  route,
  waypoints,
  timing,
  stopsMinutes,
  online,
  open,
  onClose,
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
  onShowOnMap: (segments: Coordinate[][]) => void;
}) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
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
  return (
    <aside
      id="ai-route-chat"
      className="route-chat"
      aria-labelledby="route-chat-heading"
      hidden={!open}
      data-expanded={expanded}
    >
      <header className="route-chat-header">
        <h2 ref={heading} id="route-chat-heading" tabIndex={-1}>
          {t('Route chat')}
        </h2>
        <Button
          className="route-chat-expand"
          type="button"
          variant="ghost"
          size="icon"
          aria-pressed={expanded}
          aria-label={t('Expand route chat')}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? (
            <ArrowDownToLine aria-hidden="true" />
          ) : (
            <ArrowUpFromLine aria-hidden="true" />
          )}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('Collapse route chat')}
          onClick={() => {
            setExpanded(false);
            onClose();
          }}
        >
          <X aria-hidden="true" />
        </Button>
      </header>
      <div
        className="route-chat-scroll"
        ref={scroll}
        tabIndex={0}
        role="region"
        aria-label={t('Route chat messages')}
      >
        {summary && (
          <details className="route-chat-context">
            <summary>
              {t('Route context')} · {provider}
            </summary>
            <AiRouteSummaryPreview summary={summary} />
          </details>
        )}
        {!summary && <p>{t('Prepare a current route to use route chat.')}</p>}
        {summary && !turns.length && !pending && !chat.stale && (
          <div className="route-chat-suggestions">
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
              <p className="route-chat-answer">
                <span className="sr-only">{t('AI assistant')}: </span>
                {answer.text}
              </p>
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
          <div role="status">
            <p className="route-chat-question">{chat.draft.trim()}</p>
            <p>{t('AI is replying…')}</p>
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
            <Button type="button" variant="outline" onClick={chat.refresh} disabled={!summary}>
              {t('Update route context')}
            </Button>
          </div>
        )}
        {!chat.stale && chat.state.status === 'error' && (
          <p role="alert">{t(chat.state.message)}</p>
        )}
        <small id="route-chat-disclosure">
          {t(
            'Sending shares your message, the previous exchange and the route summary with {{provider}}. Avoid personal details. Verify AI advice independently.',
            { provider },
          )}
        </small>
        <Textarea
          ref={input}
          rows={2}
          aria-label={t('Your question')}
          aria-describedby="route-chat-disclosure"
          placeholder={t('Ask about this route…')}
          maxLength={CHAT_QUESTION_LIMIT}
          value={chat.draft}
          onChange={(event) => chat.setDraft(event.target.value)}
          disabled={!canCompose}
        />
        {pending ? (
          <Button type="button" variant="outline" onClick={chat.stop}>
            {t('Stop response')}
          </Button>
        ) : (
          <Button type="submit" disabled={!canCompose || !chat.draft.trim()}>
            {chat.state.status === 'error'
              ? t('Try again')
              : t('Send to {{provider}}', { provider })}
          </Button>
        )}
      </form>
    </aside>
  );
}
