import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';

const CODES = new Set([
  'auth',
  'configuration',
  'conflict',
  'incomplete-chat',
  'invalid-chat',
  'invalid-data',
  'invalid-review',
  'invalid-social',
  'local',
  'network',
  'not-found',
  'permission',
  'places-not-configured',
  'places-unavailable',
  'quota',
  'remember-unavailable',
  'session-expired',
  'timeout',
  'too-large',
  'unavailable',
]);
const ROUTING_CATEGORIES = new Set([
  'internal_failure',
  'invalid_request',
  'not_configured',
  'upstream_credentials',
  'upstream_failure',
  'upstream_rate_limited',
  'upstream_rejected',
  'upstream_response_too_large',
  'upstream_timeout',
]);
const AI_PROVIDERS = new Set(['openai', 'openrouter', 'deepseek']);
const LOG_PROVIDERS = new Set(['ai-assistant', 'github', 'google-calendar', 'google-drive', 'ors']);
const SUBSYSTEMS = new Set(['connector', 'routing']);
const LOG = (entry) => console.info(JSON.stringify(entry));

export function setRequestId(res) {
  const requestId = randomUUID();
  res.setHeader('X-Request-Id', requestId);
  return requestId;
}

export function createRequestLogger({ logger = LOG, requestId, started = performance.now() } = {}) {
  return ({
    subsystem,
    provider,
    modelProvider,
    action,
    stage,
    reason,
    code,
    status,
    category,
    durationMs = Math.round(performance.now() - started),
  }) => {
    try {
      const entry = {
        event: 'api_failure',
        ...(requestId && { requestId }),
        durationMs,
        ...(Number.isInteger(status) && { status }),
        ...(SUBSYSTEMS.has(subsystem) && { subsystem }),
        ...(LOG_PROVIDERS.has(provider) && { provider }),
        ...(AI_PROVIDERS.has(modelProvider) && { modelProvider }),
        ...(action && { action }),
        ...(stage && { stage }),
        ...(reason && { reason }),
        ...(CODES.has(code) && { code }),
        ...(ROUTING_CATEGORIES.has(category) && { category }),
      };
      logger(entry);
    } catch {
      // Logging must never change an API response.
    }
  };
}

export const requestLogger = LOG;
