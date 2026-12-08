import { aiReviewSections, type AiReviewResult, type AiRouteSummary } from '../../domain/aiReview';
import type { TimeScenarioComparison } from '../../domain/timeScenario';
import type { AiGarageBike } from '../../domain/bike';
import type { AiComparisonRoute } from '../../domain/comparison';
import type { LocatedStop } from '../../domain/aiRoutePlan';
import { isLocatedStop } from '../placeSearch';
import { normalizeComparisonDurations } from '../../../../shared/ai-time.mjs';
import { AI_SESSION_SECONDS } from '../../../../shared/ai-session.mjs';
import { AI_MODELS, isAllowedAiModel } from '../../../../shared/ai-models.mjs';
import {
  readSocialSuggestion,
  type SocialFacts,
  type SocialSuggestion,
} from '../../../../shared/ai-social.mjs';
import {
  CHAT_MAP_TARGETS,
  CHAT_POINT_LIMIT,
  chatCoordinates,
  chatPlaceQueries,
  validChatPlan,
  type ChatPlaceQuery,
} from '../../../../shared/ai-chat.mjs';

const MAX_CHAT_STREAM_BYTES = 128 * 1024;

export const AI_PROVIDERS = {
  openai: { label: 'OpenAI', models: AI_MODELS.openai },
  openrouter: { label: 'OpenRouter', models: AI_MODELS.openrouter },
  deepseek: { label: 'DeepSeek', models: AI_MODELS.deepseek },
} as const;

export type AiProvider = keyof typeof AI_PROVIDERS;
export type AiCredentials = { provider: AiProvider; model: string; key: string };
export type RememberedAiConnection = {
  provider: AiProvider;
  model: string;
  expiresAt: number;
  sessionId: string;
};
export type AiConnectionState = AiCredentials | RememberedAiConnection;
export type AiChatMessage = { role: 'user' | 'assistant'; content: string };
export type AiChatTarget = (typeof CHAT_MAP_TARGETS)[number];
export type AiChatProgress = 'compare_time_budget' | 'prepare_place_search';
export type AiChatStreamHandlers = {
  onProgress?: (step: AiChatProgress) => void;
  onText?: (text: string) => void;
  onTextReset?: () => void;
};
export type AiChatAnswer = {
  text: string;
  target: AiChatTarget | null;
  plan?: string[];
  placeQueries?: ChatPlaceQuery[];
  pendingPlace?: ChatPlaceQuery;
  planUnavailable?: true;
};
export type AiOperation =
  | { action: 'check'; remember?: true }
  | { action: 'review'; language: 'ru' | 'en'; summary: AiRouteSummary }
  | { action: 'compare'; language: 'ru' | 'en'; comparison: TimeScenarioComparison }
  | { action: 'social'; language: 'ru' | 'en'; facts: SocialFacts }
  | ({
      action: 'chat';
      language: 'ru' | 'en';
      messages: AiChatMessage[];
      conditions?: string[];
    } & (
      | {
          summary: AiRouteSummary | null;
          pointCount?: number;
          comparisonRoutes?: never;
          garageBikes?: never;
        }
      | {
          comparisonRoutes: readonly AiComparisonRoute[];
          summary?: never;
          pointCount?: never;
          garageBikes?: never;
        }
      | {
          garageBikes: readonly AiGarageBike[];
          summary?: never;
          pointCount?: never;
          comparisonRoutes?: never;
        }
    ));

export function aiErrorMessage(error: unknown) {
  const code = error instanceof Error ? error.message : '';
  switch (code) {
    case 'places-not-configured':
      return 'Place search is not configured here. Choose a point on the map or enter coordinates.';
    case 'places-unavailable':
      return 'Place search is unavailable. Try again or enter coordinates.';
    case 'auth':
      return 'The provider rejected the API key.';
    case 'not-found':
      return 'The model is unavailable for this request.';
    case 'quota':
      return 'The provider quota or rate limit was reached.';
    case 'timeout':
      return 'The AI provider timed out.';
    case 'configuration':
      return 'AI assistant is not enabled on this deployment.';
    case 'remember-unavailable':
      return 'This deployment cannot remember AI sessions. Uncheck the option and try again.';
    case 'session-expired':
      return 'The remembered AI session has ended. Reconnect the assistant.';
    case 'missing-credentials':
      return 'Enter an API key.';
    case 'invalid-data':
      return 'Check the API key, model or route summary.';
    case 'invalid-review':
      return 'The AI provider returned an incomplete review. Try again.';
    case 'invalid-social':
      return 'The AI provider returned no usable social media suggestion. Try again.';
    case 'invalid-chat':
      return 'The AI provider returned no usable reply. Try again.';
    case 'incomplete-chat':
      return 'The AI reply was cut short. Try a more specific question.';
    default:
      return 'The AI request failed. Try again.';
  }
}

async function readChatProgress(
  response: Response,
  signal: AbortSignal,
  handlers: AiChatStreamHandlers,
): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('invalid-chat');
  const decoder = new TextDecoder();
  let pending = '';
  let size = 0;
  let result: unknown;
  try {
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_CHAT_STREAM_BYTES) throw new Error('invalid-chat');
      pending += decoder.decode(value, { stream: true });
      let end: number;
      while ((end = pending.indexOf('\n')) >= 0) {
        const frame: unknown = JSON.parse(pending.slice(0, end));
        pending = pending.slice(end + 1);
        if (!frame || typeof frame !== 'object' || result !== undefined)
          throw new Error('invalid-chat');
        if ('progress' in frame) {
          if (frame.progress !== 'compare_time_budget' && frame.progress !== 'prepare_place_search')
            throw new Error('invalid-chat');
          handlers.onProgress?.(frame.progress);
        } else if ('delta' in frame) {
          if (typeof frame.delta !== 'string') throw new Error('invalid-chat');
          if (frame.delta) handlers.onText?.(frame.delta);
        } else if ('reset' in frame) {
          if (frame.reset !== true) throw new Error('invalid-chat');
          handlers.onTextReset?.();
        } else if ('answer' in frame || 'error' in frame) {
          result = frame;
        } else throw new Error('invalid-chat');
      }
    }
    if (pending || result === undefined) throw new Error('invalid-chat');
    return result;
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function postAi(
  body: object,
  signal: AbortSignal,
  options: { key?: string; cookies?: boolean; stream?: AiChatStreamHandlers } = {},
) {
  const response = await fetch('/api/ai-assistant', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Roamlet-Request': '1',
      ...(options.stream && { Accept: 'application/x-ndjson, application/json' }),
      ...(options.key !== undefined && { Authorization: `Bearer ${options.key}` }),
    },
    cache: 'no-store',
    credentials: options.cookies ? 'same-origin' : 'omit',
    redirect: 'error',
    body: JSON.stringify(body),
    signal,
  });
  if (response.status === 429) throw new Error('quota');
  const streamed =
    options.stream &&
    response.headers.get('Content-Type')?.split(';')[0] === 'application/x-ndjson';
  const data: unknown =
    streamed && options.stream
      ? await readChatProgress(response, signal, options.stream)
      : await response.json();
  if (typeof data !== 'object' || data === null) throw new Error('unavailable');
  if (!response.ok || (streamed && 'error' in data)) {
    const error = 'error' in data ? data.error : null;
    const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
    throw new Error(typeof code === 'string' ? code : 'unavailable');
  }
  return data;
}

export async function requestAi(
  credentials: AiConnectionState,
  operation: Extract<AiOperation, { action: 'check' }>,
  signal: AbortSignal,
): Promise<AiConnectionState>;
export async function requestAi(
  credentials: AiConnectionState,
  operation: Extract<AiOperation, { action: 'review' }>,
  signal: AbortSignal,
): Promise<AiReviewResult>;
export async function requestAi(
  credentials: AiConnectionState,
  operation: Extract<AiOperation, { action: 'compare' }>,
  signal: AbortSignal,
): Promise<string>;
export async function requestAi(
  credentials: AiConnectionState,
  operation: Extract<AiOperation, { action: 'social' }>,
  signal: AbortSignal,
): Promise<SocialSuggestion>;
export async function requestAi(
  credentials: AiConnectionState,
  operation: Extract<AiOperation, { action: 'chat' }>,
  signal: AbortSignal,
  stream?: AiChatStreamHandlers,
): Promise<AiChatAnswer>;
export async function requestAi(
  connection: AiConnectionState,
  operation: AiOperation,
  signal: AbortSignal,
  stream?: AiChatStreamHandlers,
): Promise<AiConnectionState | AiReviewResult | AiChatAnswer | SocialSuggestion | string> {
  const { provider, model } = connection;
  const key = 'key' in connection ? connection.key : undefined;
  const data = await postAi(
    {
      provider,
      model,
      ...operation,
      ...('sessionId' in connection && { sessionId: connection.sessionId }),
    },
    signal,
    {
      key,
      cookies: key === undefined || operation.action === 'check',
      stream,
    },
  );
  if (operation.action === 'check' && 'connected' in data && data.connected === true) {
    if ('key' in connection && !operation.remember) return connection;
    if (!hasRememberedAiHint()) throw new Error('remember-unavailable');
    const lease = readLease(data);
    if (lease) return { provider, model, ...lease };
  }
  if (operation.action === 'review') {
    if ('review' in data && isAiReview(data.review)) return data.review;
    throw new Error('invalid-review');
  }
  if (operation.action === 'social') {
    const suggestion =
      'suggestion' in data && readSocialSuggestion(data.suggestion, operation.facts);
    if (suggestion) return suggestion;
    throw new Error('invalid-social');
  }
  if (operation.action === 'chat' && 'answer' in data) {
    const answer = data.answer;
    if (
      answer &&
      typeof answer === 'object' &&
      'text' in answer &&
      typeof answer.text === 'string' &&
      answer.text.trim() &&
      'target' in answer &&
      (answer.target === null || CHAT_MAP_TARGETS.some((target) => target === answer.target))
    ) {
      const placeQueries =
        'placeQueries' in answer ? chatPlaceQueries(answer.placeQueries, operation.messages) : [];
      const plan =
        operation.pointCount !== undefined &&
        'plan' in answer &&
        validChatPlan(
          answer.plan,
          operation.pointCount,
          chatCoordinates(operation.messages).length,
          placeQueries.length,
        ) &&
        placeQueries.every(
          (_, index) => Array.isArray(answer.plan) && answer.plan.includes(`L${index + 1}`),
        )
          ? answer.plan
          : null;
      const pendingPlace =
        !plan &&
        operation.pointCount !== undefined &&
        operation.pointCount > 0 &&
        operation.pointCount < CHAT_POINT_LIMIT &&
        'pendingPlace' in answer
          ? chatPlaceQueries([answer.pendingPlace], operation.messages)[0]
          : undefined;
      return {
        text: answer.text,
        target: operation.comparisonRoutes
          ? null
          : (CHAT_MAP_TARGETS.find((target) => target === answer.target) ?? null),
        ...(plan && { plan }),
        ...(plan && placeQueries.length && { placeQueries }),
        ...(pendingPlace && { pendingPlace }),
        ...(operation.pointCount !== undefined &&
          !plan &&
          !pendingPlace &&
          ('plan' in answer ||
            ('planUnavailable' in answer && answer.planUnavailable === true)) && {
            planUnavailable: true,
          }),
      };
    }
  }
  if (
    operation.action === 'compare' &&
    'explanation' in data &&
    typeof data.explanation === 'string' &&
    data.explanation.trim() &&
    data.explanation.length <= 1200
  )
    return normalizeComparisonDurations(data.explanation, operation.language);
  throw new Error('unavailable');
}

export async function findAiChatPlaces(
  connection: AiConnectionState,
  names: string[],
  signal: AbortSignal,
): Promise<LocatedStop[][]> {
  const data = await postAi(
    {
      action: 'find-places',
      provider: connection.provider,
      model: connection.model,
      names,
      ...('sessionId' in connection && { sessionId: connection.sessionId }),
    },
    signal,
    'key' in connection ? { key: connection.key } : { cookies: true },
  );
  if (
    !('results' in data) ||
    !Array.isArray(data.results) ||
    data.results.length !== names.length ||
    !data.results.every(
      (result) => Array.isArray(result) && result.length <= 4 && result.every(isLocatedStop),
    )
  ) {
    throw new Error('places-unavailable');
  }
  return data.results;
}

function isAiReview(value: unknown): value is AiReviewResult {
  if (value === null || typeof value !== 'object') return false;
  const entries = Object.entries(value);
  return (
    entries.length === aiReviewSections.length &&
    aiReviewSections.every((section) =>
      entries.some(
        ([key, text]) =>
          key === section && typeof text === 'string' && text.trim() && text.length <= 600,
      ),
    )
  );
}

function readLease(data: object) {
  const now = Date.now();
  if (
    !('expiresAt' in data) ||
    typeof data.expiresAt !== 'number' ||
    !Number.isSafeInteger(data.expiresAt) ||
    data.expiresAt <= now ||
    data.expiresAt - now > AI_SESSION_SECONDS * 1000 + 60_000 ||
    !('sessionId' in data) ||
    typeof data.sessionId !== 'string' ||
    !/^[a-f0-9]{32}$/.test(data.sessionId)
  )
    return null;
  return { expiresAt: data.expiresAt, sessionId: data.sessionId };
}

export function hasRememberedAiHint() {
  return document.cookie.split(';').some((cookie) => cookie.trim() === 'roamlet-ai-remembered=1');
}

export async function getAiRememberAvailability(signal: AbortSignal) {
  const data = await postAi({ action: 'capabilities' }, signal);
  if (!('rememberAvailable' in data) || typeof data.rememberAvailable !== 'boolean') {
    throw new Error('unavailable');
  }
  return data.rememberAvailable;
}

export async function restoreAiConnection(
  signal: AbortSignal,
): Promise<RememberedAiConnection | null> {
  const data = await postAi({ action: 'session' }, signal, { cookies: true });
  if ('connected' in data && data.connected === false) return null;
  const lease = readLease(data);
  if (
    lease &&
    'connected' in data &&
    data.connected === true &&
    'provider' in data &&
    (data.provider === 'openai' ||
      data.provider === 'openrouter' ||
      data.provider === 'deepseek') &&
    'model' in data &&
    isAllowedAiModel(data.provider, data.model)
  ) {
    return { provider: data.provider, model: data.model, ...lease };
  }
  throw new Error('unavailable');
}

export async function forgetAiConnection(signal: AbortSignal) {
  const data = await postAi({ action: 'disconnect' }, signal, { cookies: true });
  if (!('connected' in data) || data.connected !== false) throw new Error('unavailable');
}
