import { useEffect, useState } from 'react';
import { CHAT_QUESTION_LIMIT } from '../../../shared/ai-chat.mjs';
import type { AiRouteSummary } from '../domain/aiReview';
import type { PlannedRoute } from '../domain/types';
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
) {
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<{ question: string; answer: AiChatAnswer }[]>([]);
  const [context, setContext] = useState<{
    route: PlannedRoute;
    revision: string;
    connection: AiConnectionState;
  } | null>(null);
  const { state, run, reset } = useAiRequest<AiChatAnswer>();
  const revision = JSON.stringify(summary) ?? '';
  const stale = Boolean(
    context &&
    (context.route !== route || context.revision !== revision || context.connection !== connection),
  );
  const pending = state.status === 'pending';

  useEffect(() => {
    if ((stale || !online) && pending) reset();
  }, [stale, online, pending, reset]);

  function send() {
    const question = draft.trim();
    if (
      !route ||
      !summary ||
      stale ||
      !online ||
      pending ||
      !question ||
      question.length > CHAT_QUESTION_LIMIT
    )
      return;
    const previous = turns.at(-1);
    const messages: AiChatMessage[] = previous
      ? [
          { role: 'user', content: previous.question },
          { role: 'assistant', content: previous.answer.text },
        ]
      : [];
    messages.push({ role: 'user', content: question });
    setContext({ route, revision, connection });
    void run(
      (signal) => requestAi(connection, { action: 'chat', language, summary, messages }, signal),
      (answer) => {
        setTurns((current) => [...current, { question, answer }]);
        setDraft('');
      },
    );
  }

  function refresh() {
    reset();
    setContext(null);
    setTurns([]);
    setDraft('');
  }

  return { draft, setDraft, turns, state, stale, pending, send, stop: reset, refresh };
}
