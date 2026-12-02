import { useEffect, useState } from 'react';
import {
  CHAT_HISTORY_TURNS,
  CHAT_QUESTION_LIMIT,
  chatCoordinates,
} from '../../../shared/ai-chat.mjs';
import type { AiRouteSummary } from '../domain/aiReview';
import { resolveAiRoutePlan } from '../domain/aiRoutePlan';
import type { PlannedRoute, Waypoint } from '../domain/types';
import {
  requestAi,
  type AiChatAnswer,
  type AiChatMessage,
  type AiConnectionState,
} from '../services/connectors/aiAssistant';
import { useAiRequest } from './useAiRequest';

export function useAiRouteChat(
  connection: AiConnectionState,
  route: PlannedRoute | null,
  summary: AiRouteSummary | undefined,
  language: 'en' | 'ru',
  online: boolean,
  editablePoints?: readonly Waypoint[],
) {
  const [draft, setDraft] = useState('');
  const [submittedQuestion, setSubmittedQuestion] = useState('');
  const [turns, setTurns] = useState<
    { question: string; answer: AiChatAnswer; proposal: Waypoint[] | null }[]
  >([]);
  const [context, setContext] = useState<{
    route: PlannedRoute | null;
    revision: string;
    connection: AiConnectionState;
    editablePoints?: readonly Waypoint[];
  } | null>(null);
  const { state, run, reset } = useAiRequest<AiChatAnswer>();
  const revision = JSON.stringify(summary) ?? '';
  const stale = Boolean(
    context &&
    (context.route !== route ||
      context.revision !== revision ||
      context.connection !== connection ||
      context.editablePoints !== editablePoints),
  );
  const pending = state.status === 'pending';

  useEffect(() => {
    if ((stale || !online) && pending) {
      reset();
      if (!stale) setDraft((current) => current || submittedQuestion);
    }
  }, [stale, online, pending, reset, submittedQuestion]);

  function send(text = draft) {
    const question = text.trim();
    if (
      (!summary && !editablePoints) ||
      stale ||
      !online ||
      pending ||
      !question ||
      question.length > CHAT_QUESTION_LIMIT
    )
      return;
    const messages = turns
      .slice(-CHAT_HISTORY_TURNS)
      .flatMap<AiChatMessage>(({ question, answer }) => [
        { role: 'user', content: question },
        { role: 'assistant', content: answer.text },
      ]);
    messages.push({ role: 'user', content: question });
    setContext({ route, revision, connection, editablePoints });
    setSubmittedQuestion(question);
    if (draft.trim() === question) setDraft('');
    void run(
      (signal) =>
        requestAi(
          connection,
          {
            action: 'chat',
            language,
            summary: summary ?? null,
            messages,
            ...(editablePoints && { pointCount: editablePoints.length }),
          },
          signal,
        ),
      (answer) => {
        const proposal =
          answer.plan && editablePoints
            ? resolveAiRoutePlan(answer.plan, editablePoints, chatCoordinates(messages))
            : null;
        setTurns((current) => [...current, { question, answer, proposal }]);
      },
    );
  }

  function stop() {
    reset();
    setDraft((current) => current || submittedQuestion);
  }

  function refresh() {
    reset();
    setContext(null);
    setTurns([]);
    setDraft('');
    setSubmittedQuestion('');
  }

  return { draft, setDraft, submittedQuestion, turns, state, stale, pending, send, stop, refresh };
}
