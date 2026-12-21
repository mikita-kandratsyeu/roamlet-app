import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CHAT_CONDITION_LIMIT,
  CHAT_HISTORY_TURNS,
  CHAT_QUESTION_LIMIT,
  chatCoordinates,
  chatEditPlan,
} from '../../../shared/ai-chat.mjs';
import type { AiRouteSummary } from '../domain/aiReview';
import type { AiGarageBike } from '../domain/bike';
import type { AiComparisonRoute } from '../domain/comparison';
import { chatStopPlacement, resolveAiRoutePlan, type NamedRoutePlan } from '../domain/aiRoutePlan';
import type { PlannedRoute, Waypoint } from '../domain/types';
import { translateMessage } from '../i18n';
import {
  requestAi,
  type AiChatAnswer,
  type AiChatMessage,
  type AiChatProgress,
  type AiConnectionState,
} from '../services/connectors/aiAssistant';
import { useAiRequest } from './useAiRequest';

const emptyConditions = () => Array.from({ length: CHAT_CONDITION_LIMIT }, () => '');

export function useAiRouteChat(
  connection: AiConnectionState,
  route: PlannedRoute | null,
  summary: AiRouteSummary | undefined,
  language: 'en' | 'ru',
  online: boolean,
  editablePoints?: readonly Waypoint[],
  comparisonRoutes?: readonly AiComparisonRoute[],
  garageBikes?: readonly AiGarageBike[],
) {
  const [draft, setDraft] = useState('');
  const [conditions, setConditions] = useState(emptyConditions);
  const [firstCurrentTurn, setFirstCurrentTurn] = useState(0);
  const [submittedQuestion, setSubmittedQuestion] = useState('');
  const [progress, setProgress] = useState<AiChatProgress[]>([]);
  const [turns, setTurns] = useState<
    {
      question: string;
      answer: AiChatAnswer;
      proposal: Waypoint[] | null;
      namedPlan?: NamedRoutePlan;
    }[]
  >([]);
  const [context, setContext] = useState<{
    route: PlannedRoute | null;
    revision: string;
    connection: AiConnectionState;
    editablePoints?: readonly Waypoint[];
    invalidated?: 'route' | 'connection';
  } | null>(null);
  const current = useRef({
    connection,
    editablePoints,
    hasContext: false,
    online,
    revision: '',
    route,
    turnsLength: 0,
  });
  const { state, run, reset } = useAiRequest<AiChatAnswer>();
  const revision = JSON.stringify(garageBikes ?? comparisonRoutes ?? summary) ?? '';
  const hasContext = Boolean(garageBikes?.length || comparisonRoutes || summary || editablePoints);
  current.current = {
    connection,
    editablePoints,
    hasContext,
    online,
    revision,
    route,
    turnsLength: turns.length,
  };
  const connectionChanged = Boolean(
    context && (context.invalidated === 'connection' || context.connection !== connection),
  );
  const routeChanged = Boolean(
    context &&
    (context.invalidated === 'route' ||
      context.route !== route ||
      context.revision !== revision ||
      context.editablePoints !== editablePoints),
  );
  const invalidated = connectionChanged ? 'connection' : routeChanged ? 'route' : undefined;
  if (context && invalidated !== context.invalidated) setContext({ ...context, invalidated });
  const stale = invalidated !== undefined;
  const pending = state.status === 'pending';

  useEffect(() => {
    if ((stale || !online) && pending) {
      reset();
      if (!connectionChanged) setDraft((current) => current || submittedQuestion);
    }
  }, [stale, connectionChanged, online, pending, reset, submittedQuestion]);

  function send(text = draft) {
    const question = text.trim();
    if (
      !hasContext ||
      stale ||
      !online ||
      pending ||
      !question ||
      question.length > CHAT_QUESTION_LIMIT
    )
      return;
    const messages = turns
      .slice(Math.max(firstCurrentTurn, turns.length - CHAT_HISTORY_TURNS))
      .flatMap<AiChatMessage>(({ question, answer }) => [
        { role: 'user', content: question },
        { role: 'assistant', content: answer.text },
      ]);
    messages.push({ role: 'user', content: question });
    const pinned = conditions.map((value) => value.trim()).filter(Boolean);
    setContext({ route, revision, connection, editablePoints });
    setSubmittedQuestion(question);
    setProgress([]);
    if (draft.trim() === question) setDraft('');
    function recordAnswer(answer: AiChatAnswer) {
      const coordinates = answer.plan ? chatCoordinates(messages) : [];
      const namedPlan =
        answer.plan && answer.placeQueries
          ? { ids: answer.plan, places: answer.placeQueries, coordinates }
          : undefined;
      const proposal =
        answer.plan && editablePoints && !namedPlan
          ? resolveAiRoutePlan(answer.plan, editablePoints, coordinates)
          : null;
      setTurns((current) => [...current, { question, answer, proposal, namedPlan }]);
    }
    const pendingPlace =
      turns.length > firstCurrentTurn ? turns.at(-1)?.answer.pendingPlace : undefined;
    const placement = pendingPlace ? chatStopPlacement(question) : undefined;
    if (editablePoints && pendingPlace && placement !== undefined) {
      const edit =
        placement === 'end'
          ? { op: 'append', stop: 'L1' }
          : { op: 'insert', stop: 'L1', after: placement };
      const plan = chatEditPlan(edit, editablePoints.length, 0, 1);
      reset();
      recordAnswer(
        plan
          ? {
              text: translateMessage('Review the proposed stop before applying changes.'),
              target: null,
              plan,
              placeQueries: [pendingPlace],
            }
          : {
              text: translateMessage(
                'That stop number is not on this route. Choose an existing stop or say “at the end”.',
              ),
              target: null,
              pendingPlace,
            },
      );
      return;
    }
    void run(
      (signal) =>
        requestAi(
          connection,
          {
            action: 'chat',
            language,
            messages,
            ...(pinned.length && !garageBikes && { conditions: pinned }),
            ...(garageBikes
              ? { garageBikes }
              : comparisonRoutes
                ? { comparisonRoutes }
                : {
                    summary: summary ?? null,
                    ...(editablePoints && { pointCount: editablePoints.length }),
                  }),
          },
          signal,
          {
            onProgress: (step) => {
              if (!signal.aborted)
                setProgress((current) => (current.includes(step) ? current : [...current, step]));
            },
          },
        ),
      (answer) => {
        recordAnswer(
          answer.pendingPlace
            ? {
                ...answer,
                target: null,
                text: translateMessage(
                  'Where should I add the stop: at the end or after an existing stop?',
                ),
              }
            : answer,
        );
      },
    );
  }

  function stop() {
    reset();
    setDraft((current) => current || submittedQuestion);
  }

  function continueWithRoute() {
    if (connectionChanged || !hasContext) return;
    reset();
    setFirstCurrentTurn(turns.length);
    setSubmittedQuestion('');
    setContext({ route, revision, connection, editablePoints });
  }

  const continueFromReview = useCallback(
    (question: string, review: string) => {
      const value = current.current;
      if (!value.hasContext || !value.online || !question.trim() || !review.trim()) return;
      reset();
      setFirstCurrentTurn(value.turnsLength);
      setSubmittedQuestion('');
      setContext({
        route: value.route,
        revision: value.revision,
        connection: value.connection,
        editablePoints: value.editablePoints,
      });
      setTurns((current) => [
        ...current,
        {
          question: translateMessage('Quick route review'),
          answer: { text: review, target: null },
          proposal: null,
        },
      ]);
      setDraft(question);
    },
    [reset],
  );

  function clear() {
    reset();
    setContext(null);
    setTurns([]);
    setFirstCurrentTurn(0);
    setConditions(emptyConditions());
    setDraft('');
    setSubmittedQuestion('');
  }

  return {
    draft,
    setDraft,
    submittedQuestion,
    turns,
    state,
    stale,
    pending,
    progress,
    send,
    stop,
    firstCurrentTurn,
    connectionChanged,
    continueWithRoute,
    continueFromReview,
    clear,
    conditions,
    setConditions,
    hasContext,
  };
}
