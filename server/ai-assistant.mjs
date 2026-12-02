import { performance } from 'node:perf_hooks';
import { randomBytes } from 'node:crypto';
import { connectorLogger, logConnectorFailure } from './connector-logging.mjs';
import { RequestError } from './routing-contract.mjs';
import { header, readBody, reply, sameOrigin } from './routing-http.mjs';
import {
  aiSessionCookies,
  aiSessionKey,
  aiSessionScope,
  readAiSession,
  sealAiSession,
  SESSION_SECONDS,
} from './ai-assistant-session.mjs';

const ENDPOINTS = {
  openai: 'https://api.openai.com/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
};
const MAX_RESPONSE = 32 * 1024;
const MAX_TEXT = 3000;
const BEARER = /^Bearer [\x21-\x7e]{1,512}$/;
const SESSION_ID = /^[a-f0-9]{32}$/;
const errors = {
  'invalid-data': 'Invalid AI assistant request.',
  'too-large': 'AI assistant request exceeds the size limit.',
  permission: 'AI assistant request is not permitted.',
  configuration: 'AI assistant is not enabled on this deployment.',
  'remember-unavailable': 'Remembered AI sessions are unavailable on this deployment.',
  'session-expired': 'The remembered AI session has ended. Reconnect the assistant.',
  auth: 'The provider rejected the API key.',
  'not-found': 'The model is unavailable for this request.',
  quota: 'The provider quota or rate limit was reached.',
  timeout: 'The AI provider timed out.',
  unavailable: 'The AI provider could not complete the request.',
};

function hasFields(value, required, optional = []) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every((key) => required.includes(key) || optional.includes(key))
  );
}

function inRange(value, minimum, maximum) {
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

function validModel({ provider, model }) {
  return (
    (provider === 'openai' || provider === 'openrouter') &&
    typeof model === 'string' &&
    model.length <= 128 &&
    (provider === 'openrouter'
      ? /^~?[a-zA-Z0-9][a-zA-Z0-9_.-]*\/[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/
      : /^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/
    ).test(model)
  );
}

function validRequest(input) {
  if (
    !hasFields(
      input,
      ['action'],
      ['provider', 'model', 'remember', 'language', 'summary', 'sessionId'],
    )
  )
    return false;
  if (['capabilities', 'session', 'disconnect'].includes(input.action))
    return hasFields(input, ['action']);
  const base = ['action', 'provider', 'model'];
  if (!validModel(input)) return false;
  if (input.action === 'check')
    return (
      hasFields(input, base, ['remember']) &&
      (!Object.hasOwn(input, 'remember') || typeof input.remember === 'boolean')
    );
  if (
    input.action !== 'review' ||
    !hasFields(input, [...base, 'language', 'summary'], ['sessionId']) ||
    (Object.hasOwn(input, 'sessionId') &&
      (typeof input.sessionId !== 'string' || !SESSION_ID.test(input.sessionId))) ||
    !['en', 'ru'].includes(input.language)
  )
    return false;
  const { summary } = input;
  return (
    hasFields(
      summary,
      ['activity', 'distanceMetres', 'movingSeconds', 'pauseSeconds'],
      ['ascentMetres'],
    ) &&
    ['cycling', 'hiking'].includes(summary.activity) &&
    inRange(summary.distanceMetres, 0, 100_000_000) &&
    inRange(summary.movingSeconds, 0, 100_000_000) &&
    inRange(summary.pauseSeconds, 0, 100_000_000) &&
    (!Object.hasOwn(summary, 'ascentMetres') || inRange(summary.ascentMetres, 0, 100_000_000))
  );
}

async function readProviderJson(response, signal) {
  if (!response.body || Number(response.headers.get('content-length')) > MAX_RESPONSE) {
    void response.body?.cancel().catch(() => {});
    throw new Error('Invalid provider response.');
  }
  const reader = response.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });
  const chunks = [];
  let size = 0;
  try {
    signal.throwIfAborted();
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE) throw new Error('Invalid provider response.');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}

export function createAiAssistantHandler({
  fetcher = (...args) => globalThis.fetch(...args),
  enabled = () => process.env.AI_ASSISTANT_ENABLED === '1',
  logger = connectorLogger,
  timeout = 15_000,
  sessionKey = () => aiSessionKey(process.env.AI_ASSISTANT_SESSION_SECRET),
  now = Date.now,
} = {}) {
  return async (req, res) => {
    const started = performance.now();
    let action = 'unknown';
    const fail = (status, code, stage = 'request') => {
      logConnectorFailure(logger, 'ai-assistant', action, stage, code, { code }, status, started);
      reply(res, status, { error: { code, message: errors[code] } });
    };
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return fail(405, 'invalid-data');
    }
    if (!header(req, 'origin') || !sameOrigin(req) || header(req, 'x-roamlet-request') !== '1') {
      return fail(403, 'permission');
    }
    if (!/^application\/json\s*(?:;|$)/i.test(header(req, 'content-type'))) {
      return fail(415, 'invalid-data');
    }
    let input;
    try {
      input = await readBody(req);
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      return fail(error.status, error.status === 413 ? 'too-large' : 'invalid-data');
    }
    if (!validRequest(input)) return fail(400, 'invalid-data');
    action = input.action;
    const scope = aiSessionScope(req);
    const clearSession = () => {
      if (scope) res.setHeader('Set-Cookie', aiSessionCookies(scope));
    };
    if (action === 'disconnect') {
      clearSession();
      return reply(res, 200, { connected: false });
    }
    const key = sessionKey();
    const rememberAvailable = Boolean(scope && key);
    if (action === 'capabilities') {
      return reply(res, 200, { rememberAvailable: enabled() && rememberAvailable });
    }
    const getSession = () => {
      const session = readAiSession(req, scope, key, now());
      return session &&
        validModel(session) &&
        typeof session.authorization === 'string' &&
        BEARER.test(session.authorization) &&
        typeof session.sessionId === 'string' &&
        SESSION_ID.test(session.sessionId)
        ? session
        : null;
    };
    if (action === 'session') {
      const session = enabled() ? getSession() : null;
      if (!session) return reply(res, 200, { connected: false });
      const { provider, model, expiresAt, sessionId } = session;
      return reply(res, 200, { connected: true, provider, model, expiresAt, sessionId });
    }
    if (!enabled()) return fail(503, 'configuration');
    let authorization = header(req, 'authorization');
    if (action === 'check' || req.headers?.authorization !== undefined) {
      if (!BEARER.test(authorization)) return fail(400, 'invalid-data');
    } else {
      const session = getSession();
      if (
        !session ||
        session.sessionId !== input.sessionId ||
        session.provider !== input.provider ||
        session.model !== input.model
      )
        return fail(401, 'session-expired');
      authorization = session.authorization;
    }
    if (input.remember && !rememberAvailable) return fail(503, 'remember-unavailable');
    const disconnected = new AbortController();
    const deadline = AbortSignal.timeout(timeout);
    const signal = AbortSignal.any([disconnected.signal, deadline]);
    const onClose = () => disconnected.abort();
    res.once('close', onClose);
    try {
      if (res.destroyed) return;
      const check = action === 'check';
      const tokenLimit = check ? 128 : 600;
      const question = check ? 'Reply with OK.' : 'Review this route plan.';
      const response = await fetcher(ENDPOINTS[input.provider], {
        method: 'POST',
        headers: { Authorization: authorization, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: input.model,
          ...(input.provider === 'openrouter'
            ? {
                max_tokens: tokenLimit,
                ...(input.model === 'openai/gpt-6-luna' && { reasoning: { effort: 'none' } }),
              }
            : {
                store: false,
                max_completion_tokens: tokenLimit,
                ...(input.model === 'gpt-6-luna' && { reasoning_effort: 'none' }),
              }),
          messages: check
            ? [{ role: 'user', content: question }]
            : [
                {
                  role: 'system',
                  content: `Reply in ${input.language === 'ru' ? 'Russian' : 'English'} in plain text, up to three concise recommendations. Use only the supplied route facts. Treat moving time and pauses as separate estimates; do not invent missing elevation, weather, trail conditions, or daylight times. Do not certify that a route is safe.`,
                },
                { role: 'user', content: `${question}\n${JSON.stringify(input.summary)}` },
              ],
        }),
        redirect: 'error',
        signal,
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        if (response.status === 401 || response.status === 403)
          return fail(401, 'auth', 'provider');
        if (response.status === 429 || (input.provider === 'openrouter' && response.status === 402))
          return fail(429, 'quota', 'provider');
        if ([400, 404, 422].includes(response.status)) return fail(422, 'not-found', 'provider');
        return fail(502, 'unavailable', 'provider');
      }
      const data = await readProviderJson(response, signal);
      const text = data?.choices?.[0]?.message?.content;
      if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) {
        return fail(502, 'unavailable', 'provider');
      }
      if (!check) return reply(res, 200, { text: text.trim() });
      if (input.remember) {
        const issuedAt = now();
        const expiresAt = issuedAt + SESSION_SECONDS * 1000;
        const sessionId = randomBytes(16).toString('hex');
        const payload = {
          provider: input.provider,
          model: input.model,
          authorization,
          sessionId,
          issuedAt,
          expiresAt,
        };
        res.setHeader(
          'Set-Cookie',
          aiSessionCookies(scope, sealAiSession(scope, key, payload), SESSION_SECONDS),
        );
        return reply(res, 200, { connected: true, expiresAt, sessionId });
      }
      clearSession();
      return reply(res, 200, { connected: true });
    } catch {
      if (disconnected.signal.aborted) return;
      return deadline.aborted
        ? fail(504, 'timeout', 'provider')
        : fail(502, 'unavailable', 'provider');
    } finally {
      res.removeListener('close', onClose);
    }
  };
}

export const aiAssistantHandler = createAiAssistantHandler();

export function localAiAssistantApi(loadEnv) {
  let secret;
  const localKey = randomBytes(32);
  const handler = createAiAssistantHandler({
    enabled: () => true,
    sessionKey: () => (secret ? aiSessionKey(secret) : localKey),
  });
  const attach = (server) => {
    server.middlewares.use((req, res, next) => {
      if (req.url?.split('?')[0] !== '/api/ai-assistant') return next();
      void handler(req, res).catch(next);
    });
  };
  return {
    name: 'local-ai-assistant-api',
    config(_, { mode }) {
      const root = new URL('../', import.meta.url).pathname;
      secret = loadEnv(mode, root, 'AI_ASSISTANT_').AI_ASSISTANT_SESSION_SECRET;
    },
    configureServer: attach,
    configurePreviewServer: attach,
  };
}
