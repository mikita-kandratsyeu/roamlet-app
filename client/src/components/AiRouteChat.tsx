import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUpRight,
  ArrowUp,
  BotMessageSquare,
  ChevronDown,
  CircleHelp,
  Clock3,
  Copy,
  MapPin,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Mountain,
  Pin,
  RefreshCw,
  Route,
  Shield,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { CHAT_CONDITION_LENGTH, CHAT_QUESTION_LIMIT } from '../../../shared/ai-chat.mjs';
import { buildAiRouteContext, type AiReviewTiming } from '../domain/aiReview';
import type { AiGarageBike, BikeType } from '../domain/bike';

type GarageChatChoice = {
  id: string;
  name: string;
  type: BikeType;
  speedKmh: number;
  maintenanceCount: number;
  note?: string;
};
type InitialRouteReview = { question: string; review: string };
import { bikeTypeLabelKey } from './BikeTypeIcon';
import type { AiComparisonRoute } from '../domain/comparison';
import { formatDistance, formatDuration } from '../domain/format';
import type { Coordinate, PlannedRoute, Waypoint } from '../domain/types';
import { reverseWaypoints } from '../domain/waypointLegs';
import { useAiRouteChat } from '../hooks/useAiRouteChat';
import { formatNumber, translateMessage } from '../i18n';
import {
  AI_PROVIDERS,
  type AiChatTarget,
  type AiConnectionState,
  type AiProvider,
} from '../services/connectors/aiAssistant';
import { AiRouteSummaryPreview } from './AiRouteReview';
import { AiNamedRouteProposal } from './AiNamedRouteProposal';
import { Dialog } from './Dialog';
import { Button } from './ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Kbd } from './ui/kbd';
import { Textarea } from './ui/textarea';

type ChatModelId = (typeof AI_PROVIDERS)[AiProvider]['models'][number];
const chatModelLabels: Readonly<Record<string, string | undefined>> = {
  'gpt-6-luna': 'GPT-6 Luna',
  'gpt-6-sol': 'GPT-6 Sol',
  'gpt-6.2-sol': 'GPT-6.2 Sol',
  'gpt-6.3-astra': 'GPT-6.3 Astra',
  'openai/gpt-6-luna': 'GPT-6 Luna',
  'openai/gpt-6-sol': 'GPT-6 Sol',
  'openai/gpt-6.2-sol': 'GPT-6.2 Sol',
  'openai/gpt-6.3-astra': 'GPT-6.3 Astra',
  'anthropic/claude-sonnet-5.5': 'Claude Sonnet 5.5',
  'google/gemini-3.1-flash-lite': 'Gemini 3.1 Flash-Lite',
  'google/gemini-2.5-flash-lite': 'Gemini 2.5 Flash-Lite',
  'google/gemini-4-neon': 'Gemini 4 Neon',
  'deepseek/deepseek-v4.1-flash': 'DeepSeek V4.1 Flash',
  'moonshotai/kimi-k3.1-pro': 'Kimi K3.1 Pro',
  'xiaomi/mimo-v2.6-flash': 'MiMo V2.6 Flash',
  'z-ai/glm-5.4': 'GLM 5.4',
  'deepseek-flash': 'DeepSeek Flash',
  'deepseek-v4-pro': 'DeepSeek V4 Pro',
} satisfies Record<ChatModelId, string>;

function RouteChatProposal({
  title,
  points,
  active,
  onReview,
}: {
  title: string;
  points: readonly Waypoint[];
  active: boolean;
  onReview: () => void;
}) {
  const { t } = useTranslation();
  return (
    <section className="route-chat-proposal" aria-label={title} data-active={active}>
      <h3>
        <Route size={16} aria-hidden="true" />
        {title}
      </h3>
      <ol>
        {points.map((point) => (
          <li key={point.id}>{point.name}</li>
        ))}
      </ol>
      <Button type="button" size="sm" variant={active ? 'ghost' : 'outline'} onClick={onReview}>
        <MapPin aria-hidden="true" />
        {active ? t('Review changes') : t('Preview stops on map')}
      </Button>
    </section>
  );
}

function RouteChatPreviewControls({
  previous,
  next,
  headingRef,
  onDismiss,
  onApply,
}: {
  previous: readonly Waypoint[];
  next: readonly Waypoint[];
  headingRef: RefObject<HTMLHeadingElement | null>;
  onDismiss: () => void;
  onApply: () => void;
}) {
  const { t } = useTranslation();
  const previousIds = new Set(previous.map(({ id }) => id));
  const nextIds = new Set(next.map(({ id }) => id));
  const commonBefore = previous.filter(({ id }) => nextIds.has(id));
  const commonAfter = next.filter(({ id }) => previousIds.has(id));
  const added = next.length - commonAfter.length;
  const removed = previous.length - commonBefore.length;
  const reordered = commonBefore.some(({ id }, index) => commonAfter[index]?.id !== id);
  return (
    <section className="route-chat-preview-controls" aria-labelledby="route-chat-preview-heading">
      <h3 id="route-chat-preview-heading" ref={headingRef} tabIndex={-1}>
        <MapPin size={16} aria-hidden="true" />
        {t('Review route changes')}
      </h3>
      <ul>
        <li>
          {t('Stops: {{before}} → {{after}}', {
            before: formatNumber(previous.length),
            after: formatNumber(next.length),
          })}
        </li>
        {added > 0 && <li>{t('Added stops: {{count}}', { count: added })}</li>}
        {removed > 0 && <li>{t('Removed stops: {{count}}', { count: removed })}</li>}
        {reordered && <li>{t('Proposed stop order differs')}</li>}
      </ul>
      <p>{t('The dashed line shows stop order only. Your draft is unchanged.')}</p>
      <div className="route-chat-plan-actions">
        <Button type="button" size="sm" variant="outline" onClick={onDismiss}>
          {t('Dismiss preview')}
        </Button>
        <Button type="button" size="sm" onClick={onApply}>
          {t('Apply stops')}
        </Button>
      </div>
    </section>
  );
}

export function AiRouteChat({
  connection,
  route = null,
  waypoints,
  timing,
  stopsMinutes,
  online,
  open,
  onClose,
  onClearMap,
  onShowOnMap,
  planning,
  comparisonRoutes,
  garageBikes,
  garageChoices = [],
  garageFocusId = null,
  onGarageFocus,
  id = 'ai-route-chat',
  initialRouteReview,
  onInitialRouteReviewConsumed,
}: {
  connection: AiConnectionState;
  online: boolean;
  open: boolean;
  onClose: () => void;
  id?: string;
  initialRouteReview?: InitialRouteReview;
  onInitialRouteReviewConsumed?: () => void;
} & (
  | {
      comparisonRoutes?: never;
      garageBikes?: never;
      garageChoices?: never;
      garageFocusId?: never;
      onGarageFocus?: never;
      route: PlannedRoute | null;
      waypoints: readonly Waypoint[];
      timing: AiReviewTiming | null;
      stopsMinutes: number;
      initialRouteReview?: InitialRouteReview;
      onInitialRouteReviewConsumed?: () => void;
      onClearMap: () => void;
      onShowOnMap: (segments: Coordinate[][]) => void;
      planning?: {
        points: readonly Waypoint[];
        preview?: Waypoint[];
        previewOrigin?: 'reverse';
        onPreview: (points: Waypoint[], origin?: 'reverse') => void;
        onDismiss: () => void;
        onApply: (points: Waypoint[]) => void;
      };
    }
  | {
      comparisonRoutes: readonly AiComparisonRoute[];
      garageBikes?: never;
      garageChoices?: never;
      garageFocusId?: never;
      onGarageFocus?: never;
      route?: never;
      waypoints?: never;
      timing?: never;
      stopsMinutes?: never;
      initialRouteReview?: never;
      onInitialRouteReviewConsumed?: never;
      onClearMap?: never;
      onShowOnMap?: never;
      planning?: never;
    }
  | {
      garageBikes: readonly AiGarageBike[];
      garageChoices: readonly GarageChatChoice[];
      garageFocusId: string | null;
      onGarageFocus: (id: string | null) => void;
      comparisonRoutes?: never;
      route?: never;
      waypoints?: never;
      timing?: never;
      stopsMinutes?: never;
      initialRouteReview?: never;
      onInitialRouteReviewConsumed?: never;
      onClearMap?: never;
      onShowOnMap?: never;
      planning?: never;
    }
)) {
  const { t, i18n } = useTranslation();
  const title = garageBikes
    ? t('Garage chat')
    : comparisonRoutes
      ? t('Comparison chat')
      : t('Route chat');
  const errorToast = garageBikes
    ? 'garage-chat-error'
    : comparisonRoutes
      ? 'comparison-chat-error'
      : 'route-chat-error';
  const [expanded, setExpanded] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [editConditions, setEditConditions] = useState(false);
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const [placeReview, setPlaceReview] = useState<{ afterTurns: number; index: number } | null>(
    null,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const placesHeading = useRef<HTMLHeadingElement>(null);
  const focusPlaces = useRef(false);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const cancelClear = useRef<HTMLButtonElement>(null);
  const chatActionsButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const handledInitialReview = useRef<InitialRouteReview | null>(null);
  const focusAfterRefresh = useRef(false);
  const scroll = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const context = useMemo(
    () =>
      route && waypoints && stopsMinutes !== undefined
        ? buildAiRouteContext(route, waypoints, timing ?? null, stopsMinutes)
        : null,
    [route, waypoints, timing, stopsMinutes],
  );
  const summary = context?.summary;
  const chat = useAiRouteChat(
    connection,
    route,
    summary,
    i18n.resolvedLanguage === 'ru' ? 'ru' : 'en',
    online,
    planning?.points,
    comparisonRoutes,
    garageBikes,
  );
  const provider = AI_PROVIDERS[connection.provider].label;
  const { hasContext } = chat;
  const { continueFromReview } = chat;
  const canCompose = hasContext && online && !chat.stale && !chat.pending;
  const modelLabel = Object.hasOwn(chatModelLabels, connection.model)
    ? chatModelLabels[connection.model]
    : connection.model;
  const conditionCount = chat.conditions.filter((value) => value.trim()).length;

  useEffect(() => {
    if (open) heading.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (open && !chat.stale && focusAfterRefresh.current) {
      focusAfterRefresh.current = false;
      input.current?.focus({ preventScroll: true });
    }
  }, [open, chat.stale]);
  const { turns, pending, progress } = chat;
  useEffect(() => {
    if (
      !open ||
      !canCompose ||
      !initialRouteReview ||
      handledInitialReview.current === initialRouteReview
    )
      return;
    handledInitialReview.current = initialRouteReview;
    continueFromReview(initialRouteReview.question, initialRouteReview.review);
    onInitialRouteReviewConsumed?.();
  }, [canCompose, continueFromReview, initialRouteReview, onInitialRouteReviewConsumed, open]);
  const activePreview = !chat.stale ? planning?.preview : undefined;
  const reversedPreview = planning?.previewOrigin === 'reverse' ? planning.preview : undefined;
  const placeTurn = placeReview?.afterTurns === turns.length ? placeReview.index : turns.length - 1;
  const showPlaces = Boolean(
    planning &&
    !chat.stale &&
    !activePreview &&
    placeTurn >= chat.firstCurrentTurn &&
    turns[placeTurn]?.namedPlan,
  );
  useEffect(() => {
    if (open && activePreview) previewHeading.current?.focus({ preventScroll: true });
  }, [open, activePreview]);
  useEffect(() => {
    if (open && showPlaces && focusPlaces.current) {
      focusPlaces.current = false;
      placesHeading.current?.focus();
    }
  }, [open, showPlaces, placeTurn]);
  const error = !chat.stale && chat.state.status === 'error' ? chat.state : null;
  useEffect(() => {
    if (error)
      toast.error(translateMessage(error.message), { id: errorToast, position: 'top-right' });
    return () => {
      toast.dismiss(errorToast);
    };
  }, [error, errorToast]);
  useEffect(() => {
    const list = scroll.current;
    if (open && list && followLatest.current) list.scrollTop = list.scrollHeight;
  }, [open, pending, progress, turns, reversedPreview]);

  useEffect(() => {
    const list = scroll.current;
    if (!open || !list || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (followLatest.current) list.scrollTop = list.scrollHeight;
      else if (list.scrollHeight - list.scrollTop - list.clientHeight <= 48) {
        followLatest.current = true;
        setAwayFromLatest(false);
      }
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [open]);

  function scrollToLatest() {
    const list = scroll.current;
    followLatest.current = true;
    setAwayFromLatest(false);
    if (list) list.scrollTop = list.scrollHeight;
  }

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
      onShowOnMap?.(segments);
    }
  }

  const stopCount = planning?.points.length ?? 0;
  const showSuggestions =
    hasContext && !turns.length && !pending && !chat.stale && !error && !reversedPreview;
  const suggestions = garageBikes
    ? garageBikes.length === 1
      ? [
          {
            Icon: CircleHelp,
            question: t("Walk through this bike's service log and say what to check next."),
          },
          {
            Icon: Route,
            question: t(
              "Explain how this bike's type and flat-ground speed should change a planned ride.",
            ),
          },
          {
            Icon: Shield,
            question: t('What is missing from this bike before I trust it for a long ride?'),
          },
        ]
      : [
          {
            Icon: CircleHelp,
            question: t('Compare the service logs and say which bike needs attention first.'),
          },
          {
            Icon: Route,
            question: t(
              "Explain how each bike's type and flat-ground speed should change a planned ride.",
            ),
          },
          {
            Icon: Shield,
            question: t('What is missing from these bikes before I plan a long ride?'),
          },
        ]
    : comparisonRoutes
      ? [
          { Icon: Route, question: t('What are the main trade-offs between these routes?') },
          { Icon: Mountain, question: t('Which route is a better fit if I want less climbing?') },
        ]
      : summary
        ? [
            {
              Icon: Clock3,
              question: summary.details.totalRange
                ? t('How much extra time should I allow?')
                : t('What do the available time estimates cover?'),
            },
            summary.details.climbs?.largest
              ? { Icon: Mountain, question: t('Where is the largest sustained climb?') }
              : summary.details.stages && summary.details.stages.count > 1
                ? { Icon: Route, question: t('Which stage is the longest?') }
                : {
                    Icon: CircleHelp,
                    question: t('What information is missing from this route estimate?'),
                  },
          ]
        : [
            {
              Icon: MapPin,
              question:
                stopCount === 0
                  ? t('How do I set a start and finish?')
                  : t('How do I add a stop by coordinates?'),
            },
          ];
  const disclosure = garageBikes
    ? t(
        'Sending shares the selected garage bikes, your message and up to two recent exchanges with {{provider}}. Routes and map coordinates are not included. Verify AI advice independently.',
        { provider },
      )
    : comparisonRoutes
      ? t(
          'Sending shares numbered route statistics, your message, pinned conditions and up to two recent exchanges with {{provider}}. Route names and coordinates are not included unless you type them. Verify AI advice independently.',
          { provider },
        )
      : t(
          'Sending shares your message, pinned conditions, up to two exchanges about this route version and available route facts with {{provider}}. Map coordinates stay private unless you type them. Verify AI advice independently.',
          { provider },
        );
  const privacyWarning = t('Do not include personal information.');
  function send(text?: string) {
    scrollToLatest();
    (text === undefined ? input : scroll).current?.focus({ preventScroll: true });
    chat.send(text);
  }
  function resetMapContext() {
    setPlaceReview(null);
    focusPlaces.current = false;
    onClearMap?.();
    scrollToLatest();
  }
  function clear() {
    chat.clear();
    resetMapContext();
  }
  function reviewPlaces(index: number) {
    if (showPlaces && placeTurn === index) {
      placesHeading.current?.focus();
      return;
    }
    focusPlaces.current = true;
    setPlaceReview({ afterTurns: turns.length, index });
  }
  function previewReverse() {
    if (!planning || planning.points.length < 2) return;
    scrollToLatest();
    scroll.current?.focus({ preventScroll: true });
    setExpanded(false);
    planning.onPreview(reverseWaypoints([...planning.points]), 'reverse');
  }
  function applyProposal(points: Waypoint[]) {
    heading.current?.focus({ preventScroll: true });
    planning?.onApply(points);
  }
  function close() {
    setExpanded(false);
    onClose();
  }
  async function copyAnswer(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t('Answer copied'));
    } catch {
      toast.error(t('Could not copy the answer. Select the text and copy it manually.'));
    }
  }
  return (
    <aside
      id={id}
      className="route-chat"
      aria-labelledby={`${id}-heading`}
      hidden={!open}
      data-expanded={expanded}
    >
      <header className="route-chat-header mobile-sheet-header">
        <span className="route-chat-avatar" aria-hidden="true">
          <BotMessageSquare size={19} />
        </span>
        <div className="route-chat-title">
          <h2 ref={heading} id={`${id}-heading`} tabIndex={-1} aria-label={title}>
            <span className="route-chat-desktop-title">{title}</span>
            <Button
              className="mobile-sheet-toggle route-chat-mobile-toggle"
              type="button"
              variant="ghost"
              aria-label={t('Collapse route chat')}
              onClick={close}
            >
              <span className="sheet-identity">
                <strong>{title}</strong>
                <small>{modelLabel}</small>
              </span>
            </Button>
          </h2>
          <span>{modelLabel}</span>
        </div>
        <Button
          className="route-chat-header-action route-chat-expand mobile-sheet-resize"
          type="button"
          variant="ghost"
          size="icon"
          aria-pressed={expanded}
          aria-label={t(expanded ? 'Restore route chat view' : 'Expand route chat')}
          title={t(expanded ? 'Restore route chat view' : 'Expand route chat')}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              ref={chatActionsButton}
              className="route-chat-header-action mobile-sheet-resize"
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('More chat actions')}
              title={t('More chat actions')}
            >
              <MoreHorizontal aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {!garageBikes && (
              <DropdownMenuItem onSelect={() => setEditConditions(true)}>
                <Pin aria-hidden="true" />
                {t('Pinned conditions')}
                {conditionCount > 0 && (
                  <span className="ml-auto text-xs text-muted-foreground">{conditionCount}</span>
                )}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              variant="destructive"
              disabled={
                !turns.length &&
                !chat.draft &&
                !chat.stale &&
                !pending &&
                !error &&
                !reversedPreview &&
                !conditionCount
              }
              onSelect={() => setConfirmClear(true)}
            >
              <Trash2 aria-hidden="true" />
              {t('Clear chat')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          className="route-chat-header-action route-chat-desktop-close"
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('Collapse route chat')}
          onClick={close}
        >
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className="route-chat-thread">
        <div
          className="route-chat-scroll"
          ref={scroll}
          tabIndex={0}
          role="region"
          aria-label={t('Route chat messages')}
          onScroll={(event) => {
            const list = event.currentTarget;
            const nearLatest = list.scrollHeight - list.scrollTop - list.clientHeight <= 48;
            followLatest.current = nearLatest;
            setAwayFromLatest(!nearLatest);
          }}
        >
          {!hasContext && !chat.stale && <p>{t('Prepare a current route to use route chat.')}</p>}
          {showSuggestions && (
            <div className="route-chat-suggestions">
              <h3>
                {garageBikes
                  ? t('What should we look at in the garage?')
                  : comparisonRoutes
                    ? t('What would you like to compare?')
                    : summary
                      ? t('What would you like to know about this route?')
                      : t('Where should we start?')}
              </h3>
              {garageBikes ? (
                <p>
                  {t(
                    'Answers use the type, flat-ground speed and service log of the bikes shown here. They do not change a bike or a route.',
                  )}
                </p>
              ) : (
                !summary &&
                !comparisonRoutes && (
                  <p>
                    {t(
                      'Choose stops on the map or type decimal coordinates as latitude, longitude (for example: 52.5200, 13.4050).',
                    )}
                  </p>
                )
              )}
              {suggestions.map(({ question, Icon }) => (
                <Button
                  key={question}
                  variant="outline"
                  type="button"
                  disabled={!canCompose}
                  onClick={() => send(question)}
                >
                  <span className="route-chat-suggestion-icon" aria-hidden="true">
                    <Icon size={16} />
                  </span>
                  <span className="route-chat-suggestion-label">{question}</span>
                  <ArrowUpRight
                    className="route-chat-suggestion-arrow"
                    size={15}
                    aria-hidden="true"
                  />
                </Button>
              ))}
              {stopCount >= 2 && (
                <Button
                  variant="outline"
                  type="button"
                  disabled={!canCompose}
                  onClick={previewReverse}
                >
                  <span className="route-chat-suggestion-icon" aria-hidden="true">
                    <ArrowDownUp size={16} />
                  </span>
                  <span className="route-chat-suggestion-label">{t('Reverse stop order')}</span>
                  <MapPin className="route-chat-suggestion-arrow" size={15} aria-hidden="true" />
                </Button>
              )}
            </div>
          )}
          <div className="route-chat-log" role="log" aria-label={t('Route chat conversation')}>
            {turns.map(({ question, answer, proposal, namedPlan }, index) => {
              const previousRoute = chat.stale || index < chat.firstCurrentTurn;
              return (
                <div className="route-chat-turn" key={index}>
                  <p className="route-chat-question">
                    <span className="sr-only">{t('Your question')}: </span>
                    {question}
                  </p>
                  <div className="route-chat-reply">
                    <span className="route-chat-avatar" aria-hidden="true">
                      <BotMessageSquare size={16} />
                    </span>
                    <div className="route-chat-answer">
                      <span className="sr-only">{t('AI assistant')}: </span>
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{ img: ({ alt }) => (alt ? <span>{alt}</span> : null) }}
                      >
                        {answer.text}
                      </ReactMarkdown>
                    </div>
                  </div>
                  <div className="route-chat-reply-actions">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('Copy answer')}
                      title={t('Copy answer')}
                      onClick={() => void copyAnswer(answer.text)}
                    >
                      <Copy aria-hidden="true" />
                    </Button>
                    {answer.planUnavailable && (
                      <small className="route-chat-reply-context">
                        {t('No route preview was created. Try asking for one specific change.')}
                      </small>
                    )}
                    {previousRoute && (
                      <small className="route-chat-reply-context">
                        {t(
                          comparisonRoutes ? 'Earlier comparison context' : 'Earlier route context',
                        )}
                      </small>
                    )}
                    {!previousRoute && answer.target && canShow(answer.target) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => answer.target && show(answer.target)}
                      >
                        <MapPin aria-hidden="true" />
                        {t('Show on map')}
                      </Button>
                    )}
                  </div>
                  {proposal && planning && !previousRoute && (
                    <RouteChatProposal
                      title={t('Proposed stops')}
                      points={proposal}
                      active={activePreview === proposal}
                      onReview={() => {
                        if (activePreview === proposal) previewHeading.current?.focus();
                        else {
                          setExpanded(false);
                          planning.onPreview(proposal);
                        }
                      }}
                    />
                  )}
                  {namedPlan && planning && !previousRoute && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(activePreview)}
                      onClick={() => reviewPlaces(index)}
                    >
                      <MapPin aria-hidden="true" />
                      {t('Review named stops')}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
          {planning && reversedPreview && !chat.stale && (
            <div className="route-chat-local-preview">
              <RouteChatProposal
                title={t('Reversed stop order')}
                points={reversedPreview}
                active
                onReview={() => previewHeading.current?.focus()}
              />
            </div>
          )}
          {(pending || error) && (
            <div role={pending ? 'status' : undefined} className="route-chat-turn">
              <p className="route-chat-question">
                <span className="sr-only">{t('Your question')}: </span>
                {chat.submittedQuestion}
              </p>
              {pending ? (
                <div className="route-chat-reply">
                  <span className="route-chat-avatar" aria-hidden="true">
                    <BotMessageSquare size={16} />
                  </span>
                  <div className="route-chat-waiting">
                    <span className="route-chat-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span key={progress.length} className="route-chat-step">
                      {progress.length ? t('Preparing the final reply…') : t('AI is replying…')}
                    </span>
                    {progress.length > 0 && (
                      <ul className="route-chat-steps">
                        {progress.map((step) => (
                          <li key={step} className="route-chat-step">
                            {step === 'compare_time_budget'
                              ? t('Checked the route against the time limit')
                              : t('Prepared place names for your approval')}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : (
                <Button
                  className="route-chat-retry"
                  variant="outline"
                  size="sm"
                  type="button"
                  disabled={!canCompose}
                  onClick={() => send(chat.submittedQuestion)}
                >
                  {t('Try again')}
                </Button>
              )}
            </div>
          )}
        </div>
        {awayFromLatest && (
          <Button
            className="route-chat-latest"
            type="button"
            variant="outline"
            size="icon"
            aria-label={t('Go to latest message')}
            title={t('Go to latest message')}
            onClick={() => {
              scroll.current?.focus({ preventScroll: true });
              scrollToLatest();
            }}
          >
            <ArrowDown aria-hidden="true" />
          </Button>
        )}
      </div>
      <form
        className="route-chat-compose"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          if (!canCompose || !chat.draft.trim()) return;
          send();
        }}
      >
        {!online && (
          <p role="status">{t('An internet connection is required to use the AI assistant.')}</p>
        )}
        {garageBikes ? (
          <details className="route-chat-context">
            <summary>
              <span className="route-chat-context-icon" aria-hidden="true">
                <Route size={16} />
              </span>
              <span className="route-chat-context-label">{t('Garage context')}</span>
              <span className="garage-chat-context-choice">
                {garageChoices.find((choice) => choice.id === garageFocusId)?.name ??
                  t('All bikes')}
              </span>
              <ChevronDown className="route-chat-context-chevron" size={16} aria-hidden="true" />
            </summary>
            <div className="route-chat-context-body">
              <fieldset className="garage-chat-choices">
                <legend>{t('Choose which bike is included with each message.')}</legend>
                <Button
                  type="button"
                  variant="ghost"
                  className="garage-chat-choice"
                  aria-pressed={garageFocusId === null}
                  onClick={() => onGarageFocus?.(null)}
                >
                  {t('All bikes')}
                </Button>
                {garageChoices.map((choice) => {
                  const typeLabel = t(bikeTypeLabelKey(choice.type));
                  return (
                    <Button
                      key={choice.id}
                      type="button"
                      variant="ghost"
                      className="garage-chat-choice"
                      aria-pressed={garageFocusId === choice.id}
                      onClick={() => onGarageFocus?.(choice.id)}
                    >
                      <span>
                        <strong>{choice.name}</strong>
                        {choice.name === typeLabel ? '' : ` · ${typeLabel}`}
                        {' · '}
                        {t('{{speed}} km/h', { speed: formatNumber(choice.speedKmh) })}
                        {' · '}
                        {t('{{count}} maintenance entries', {
                          count: formatNumber(choice.maintenanceCount),
                        })}
                        {choice.note ? ` · ${choice.note}` : ''}
                      </span>
                    </Button>
                  );
                })}
              </fieldset>
            </div>
          </details>
        ) : comparisonRoutes ? (
          <details className="route-chat-context">
            <summary>
              <span className="route-chat-context-icon" aria-hidden="true">
                <Route size={16} />
              </span>
              <span className="route-chat-context-label">{t('Comparison context')}</span>
              <ChevronDown className="route-chat-context-chevron" size={16} aria-hidden="true" />
            </summary>
            <div className="route-chat-context-body">
              <p className="route-chat-context-note">
                {t('This summary is included with each message.')}
              </p>
              <ol className="comparison-chat-facts">
                {comparisonRoutes.map(
                  (
                    { activity, distanceMetres, durationSeconds, ascentMetres, descentMetres },
                    index,
                  ) => (
                    <li key={index}>
                      <strong>{t('Route {{number}}', { number: index + 1 })}</strong>
                      {' · '}
                      {t(activity === 'cycling' ? 'Cycling' : 'Hiking')}
                      {distanceMetres !== undefined && ` · ${formatDistance(distanceMetres)}`}
                      {durationSeconds !== undefined &&
                        ` · ${t('Original duration')}: ${formatDuration(durationSeconds)}`}
                      {ascentMetres !== undefined &&
                        ` · ${t('Ascent')}: ${formatNumber(ascentMetres)} ${t('m')}`}
                      {descentMetres !== undefined &&
                        ` · ${t('Descent')}: ${formatNumber(descentMetres)} ${t('m')}`}
                    </li>
                  ),
                )}
              </ol>
            </div>
          </details>
        ) : planning && activePreview ? (
          <RouteChatPreviewControls
            previous={planning.points}
            next={activePreview}
            headingRef={previewHeading}
            onDismiss={() => {
              scroll.current?.focus({ preventScroll: true });
              planning.onDismiss();
            }}
            onApply={() => applyProposal(activePreview)}
          />
        ) : (
          summary &&
          !showPlaces && (
            <details className="route-chat-context">
              <summary>
                <span className="route-chat-context-icon" aria-hidden="true">
                  <Route size={16} />
                </span>
                <span className="route-chat-context-label">{t('Route context')}</span>
                <span className="route-chat-context-distance">
                  {formatDistance(summary.distanceMetres)}
                </span>
                <ChevronDown className="route-chat-context-chevron" size={16} aria-hidden="true" />
              </summary>
              <div className="route-chat-context-body">
                <p className="route-chat-context-note">
                  {t('This summary is included with each message.')}
                </p>
                <AiRouteSummaryPreview summary={summary} />
              </div>
            </details>
          )
        )}
        {planning &&
          !chat.stale &&
          turns.map(
            ({ namedPlan }, index) =>
              index >= chat.firstCurrentTurn &&
              namedPlan && (
                <AiNamedRouteProposal
                  key={index}
                  connection={connection}
                  plan={namedPlan}
                  points={planning.points}
                  hidden={!showPlaces || index !== placeTurn}
                  headingRef={showPlaces && index === placeTurn ? placesHeading : undefined}
                  onPreview={(points) => {
                    setExpanded(false);
                    planning.onPreview(points);
                  }}
                  onClose={() => {
                    scroll.current?.focus({ preventScroll: true });
                    setPlaceReview({ afterTurns: turns.length, index: -1 });
                  }}
                />
              ),
          )}
        {chat.stale ? (
          <div className="route-chat-context-change">
            <span className="route-chat-avatar" aria-hidden="true">
              <RefreshCw size={16} />
            </span>
            <div role="status">
              <p>
                <strong>
                  {t(
                    chat.connectionChanged
                      ? 'AI connection changed'
                      : garageBikes
                        ? 'Garage changed'
                        : comparisonRoutes
                          ? 'Comparison changed'
                          : 'Route changed',
                  )}
                </strong>
              </p>
              <p>
                {hasContext
                  ? chat.connectionChanged
                    ? t('A new chat starts without the previous conversation.')
                    : garageBikes || comparisonRoutes
                      ? t('Earlier replies remain visible but are not sent.')
                      : t(
                          'Earlier replies remain visible but are not sent or used for map changes.',
                        )
                  : t('Prepare a current route to use route chat.')}
              </p>
            </div>
            {hasContext && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  focusAfterRefresh.current = true;
                  if (chat.connectionChanged) clear();
                  else {
                    chat.continueWithRoute();
                    resetMapContext();
                  }
                }}
              >
                {t(
                  chat.connectionChanged
                    ? 'Start new chat'
                    : garageBikes
                      ? 'Continue with updated garage'
                      : comparisonRoutes
                        ? 'Continue with updated comparison'
                        : 'Continue with updated route',
                )}
              </Button>
            )}
          </div>
        ) : (
          <div className="route-chat-composer">
            <Textarea
              ref={input}
              rows={1}
              autoComplete="off"
              spellCheck={true}
              aria-label={t('Your question')}
              aria-describedby={`${id}-disclosure`}
              placeholder={t(
                garageBikes
                  ? 'Ask about your garage…'
                  : comparisonRoutes
                    ? 'Ask about these routes…'
                    : 'Ask about this route…',
              )}
              maxLength={CHAT_QUESTION_LIMIT}
              value={chat.draft}
              onChange={(event) => chat.setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                if (!event.repeat) event.currentTarget.form?.requestSubmit();
              }}
              readOnly={pending}
              disabled={!hasContext || !online}
            />
            {pending ? (
              <Button
                key="stop"
                type="button"
                variant="outline"
                size="icon"
                aria-label={t('Stop response')}
                title={t('Stop response')}
                onClick={(event) => {
                  event.preventDefault();
                  input.current?.focus({ preventScroll: true });
                  chat.stop();
                }}
              >
                <Square aria-hidden="true" />
              </Button>
            ) : (
              <Button
                key="send"
                type="submit"
                size="icon"
                aria-label={t('Send to {{provider}}', { provider })}
                aria-keyshortcuts="Enter"
                title={t('Send to {{provider}}', { provider })}
                disabled={!canCompose || !chat.draft.trim()}
                onClick={(event) => {
                  // A second click on Stop can land on Send after the draft is restored.
                  if (event.detail > 1) event.preventDefault();
                }}
              >
                <ArrowUp aria-hidden="true" />
              </Button>
            )}
          </div>
        )}
        <div className="route-chat-meta">
          <details className="route-chat-privacy">
            <summary>
              <Shield size={14} aria-hidden="true" />
              <span>{t('Privacy')}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </summary>
            <small>
              {disclosure} {privacyWarning}
            </small>
          </details>
          {!chat.stale && (
            <Kbd
              className="route-chat-keys pointer-events-auto"
              aria-hidden="true"
              title={t('Enter to send')}
            >
              Enter
            </Kbd>
          )}
        </div>
        <span className="sr-only" id={`${id}-disclosure`}>
          {disclosure} {privacyWarning}
        </span>
      </form>
      {open && editConditions && !garageBikes && (
        <Dialog
          title={t('Pinned conditions')}
          description={t(
            'Tell the assistant what matters to you. It can use these conditions in future replies without you having to repeat them, even after you change the route.',
          )}
          compact
          returnFocusRef={chatActionsButton}
          onClose={() => setEditConditions(false)}
          footer={<Button onClick={() => setEditConditions(false)}>{t('Done')}</Button>}
        >
          <div className="grid gap-3">
            {chat.conditions.map((value, index) => (
              <label key={index} className="grid gap-1.5 text-sm">
                {t('Condition {{number}}', { number: index + 1 })}
                <Textarea
                  rows={1}
                  autoComplete="off"
                  value={value}
                  placeholder={t(
                    index === 0
                      ? 'For example: keep the trip under four hours'
                      : 'For example: avoid steep climbs',
                  )}
                  maxLength={CHAT_CONDITION_LENGTH}
                  onChange={(event) => {
                    const next = event.currentTarget.value;
                    chat.setConditions((current) =>
                      current.map((item, i) => (i === index ? next : item)),
                    );
                  }}
                />
              </label>
            ))}
            <p className="text-sm text-muted-foreground">
              {t('One condition is enough. To remove a condition, clear its field.')}
            </p>
            <p className="text-sm text-muted-foreground">
              {t(
                'Your conditions go to {{provider}} only when you send a chat message. Leave out personal details.',
                { provider },
              )}
            </p>
          </div>
        </Dialog>
      )}
      {open && confirmClear && (
        <Dialog
          title={t('Clear chat?')}
          description={t(
            garageBikes
              ? 'This removes the conversation and unsent message from this tab. Bikes in the garage will not change.'
              : 'This removes the conversation, draft and pinned conditions from this tab. The route will not change.',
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
