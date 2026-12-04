import { performance } from 'node:perf_hooks';
import { randomBytes } from 'node:crypto';
import { AI_SESSION_SECONDS } from '../shared/ai-session.mjs';
import { isAllowedAiModel } from '../shared/ai-models.mjs';
import { normalizeComparisonDurations, readableTime } from '../shared/ai-time.mjs';
import {
  CHAT_CONDITION_LENGTH,
  CHAT_CONDITION_LIMIT,
  CHAT_HISTORY_TURNS,
  CHAT_MAP_TARGETS,
  CHAT_PLACE_LIMIT,
  CHAT_POINT_LIMIT,
  CHAT_QUESTION_LIMIT,
  chatCoordinates,
  chatEditPlan,
  chatPlaceQueries,
  validChatPlan,
  validPlaceQuery,
} from '../shared/ai-chat.mjs';
import {
  SOCIAL_ACCENTS,
  SOCIAL_CAPTION_LIMIT,
  SOCIAL_FORMATS,
  SOCIAL_METRIC_LIMIT,
  SOCIAL_METRICS,
  SOCIAL_TEMPLATES,
  SOCIAL_TITLE_LIMIT,
  SOCIAL_TONES,
  readSocialSuggestion,
} from '../shared/ai-social.mjs';
import { connectorLogger, logConnectorFailure } from './connector-logging.mjs';
import { RequestError } from './routing-contract.mjs';
import { header, readBody, reply, sameOrigin } from './routing-http.mjs';
import { routingApiKey } from './routing-config.mjs';
import { readProviderJson, searchPlace } from './place-search.mjs';
import {
  aiSessionCookies,
  aiSessionKey,
  aiSessionScope,
  readAiSession,
  sealAiSession,
} from './ai-assistant-session.mjs';

const ENDPOINTS = {
  openai: 'https://api.openai.com/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
};
const MAX_TEXT = 3000;
const MAX_STREAM_RESPONSE = 32 * 1024;
const AI_REQUEST_LIMIT = 32 * 1024;
const REVIEW_SECTIONS = ['pace', 'breaks', 'buffer', 'limitations'];
const MAX_REVIEW_SECTION = 600;
const BEARER = /^Bearer [\x21-\x7e]{1,512}$/;
const SESSION_ID = /^[a-f0-9]{32}$/;
const errors = {
  'invalid-data': 'Invalid AI assistant request.',
  'invalid-review': 'The provider did not return a complete route review.',
  'invalid-social': 'The provider did not return a usable social media suggestion.',
  'invalid-chat': 'The provider did not return a usable route chat reply.',
  'incomplete-chat': 'The provider stopped before completing the route chat reply.',
  'places-not-configured': 'Place search is not configured on this deployment.',
  'places-unavailable': 'The place provider could not complete the search.',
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

function readJsonString(source, start) {
  if (source[start] !== '"') return null;
  let value = '';
  for (let index = start + 1; index < source.length; index++) {
    const char = source[index];
    if (char === '"') return { value, end: index + 1, complete: true };
    if (char === '\\') {
      const escape = source[index + 1];
      if (escape === undefined) return { value, complete: false };
      if (escape === 'u') {
        const hex = source.slice(index + 2, index + 6);
        if (hex.length < 4) return { value, complete: false };
        if (!/^[\da-f]{4}$/i.test(hex)) return null;
        value += String.fromCharCode(Number.parseInt(hex, 16));
        index += 5;
      } else {
        const escapes = {
          '"': '"',
          '\\': '\\',
          '/': '/',
          b: '\b',
          f: '\f',
          n: '\n',
          r: '\r',
          t: '\t',
        };
        if (!Object.hasOwn(escapes, escape)) return null;
        value += escapes[escape];
        index++;
      }
    } else {
      if (char.charCodeAt(0) < 0x20) return null;
      value += char;
    }
  }
  return { value, complete: false };
}

function skipJsonValue(source, start) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < source.length; index++) {
    const char = source[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '{' || char === '[') depth++;
    else if (char === '}' || char === ']') {
      if (depth === 0) return index;
      depth--;
    } else if (char === ',' && depth === 0) return index;
  }
  return null;
}

function streamedJsonText(source) {
  let index = source.search(/\S/);
  if (index < 0 || source[index] !== '{') return null;
  index++;
  while (index < source.length) {
    while (/\s/.test(source[index] ?? '') || source[index] === ',') index++;
    if (source[index] === '}' || index >= source.length) return null;
    const key = readJsonString(source, index);
    if (!key?.complete) return null;
    index = key.end;
    while (/\s/.test(source[index] ?? '')) index++;
    if (source[index] !== ':') return null;
    index++;
    while (/\s/.test(source[index] ?? '')) index++;
    if (key.value === 'text') {
      const text = readJsonString(source, index);
      return text ? text.value : null;
    }
    const end = skipJsonValue(source, index);
    if (end === null) return null;
    index = end;
  }
  return null;
}

function createChatTextEmitter(onText) {
  let content = '';
  let published = '';
  let mode;
  return {
    add(chunk) {
      content += chunk;
      if (!mode) {
        const first = content.search(/\S/);
        if (first < 0) return;
        mode = ['{', '[', '`'].includes(content[first]) ? 'json' : 'plain';
      }
      const text = mode === 'plain' ? content : streamedJsonText(content);
      if (typeof text !== 'string' || !text.startsWith(published)) return;
      const delta = text.slice(published.length);
      published = text;
      if (delta) onText(delta);
    },
    reset() {
      content = '';
      published = '';
      mode = undefined;
    },
  };
}

async function readProviderChatStream(response, signal, onContent) {
  if (
    !response.body ||
    response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !==
      'text/event-stream' ||
    Number(response.headers.get('content-length')) > MAX_STREAM_RESPONSE
  ) {
    void response.body?.cancel().catch(() => {});
    throw new Error('Invalid provider stream.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const calls = new Map();
  let pending = '';
  let eventData = [];
  let totalBytes = 0;
  let done = false;
  let finishReason = null;
  let content = '';
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener('abort', cancel, { once: true });
  const processEvent = () => {
    if (!eventData.length) return;
    const data = eventData.join('\n');
    eventData = [];
    if (data === '[DONE]') {
      done = true;
      return;
    }
    if (done) throw new Error('Invalid provider stream.');
    const chunk = JSON.parse(data);
    const choice = chunk?.choices?.find((entry) => entry?.index === undefined || entry.index === 0);
    if (!choice || !choice.delta || typeof choice.delta !== 'object')
      throw new Error('Invalid provider stream.');
    if (choice.finish_reason !== null && choice.finish_reason !== undefined) {
      if (typeof choice.finish_reason !== 'string') throw new Error('Invalid provider stream.');
      finishReason = choice.finish_reason;
    }
    const text = choice.delta.content;
    if (text !== undefined && text !== null) {
      if (typeof text !== 'string') throw new Error('Invalid provider stream.');
      content += text;
      onContent(text);
    }
    if (choice.delta.tool_calls !== undefined) {
      if (!Array.isArray(choice.delta.tool_calls)) throw new Error('Invalid provider stream.');
      for (const update of choice.delta.tool_calls) {
        if (!Number.isSafeInteger(update?.index) || update.index < 0 || update.index > 4)
          throw new Error('Invalid provider stream.');
        let call = calls.get(update.index);
        if (!call) {
          call = { id: '', type: '', function: { name: '', arguments: '' } };
          calls.set(update.index, call);
        }
        if (update.id !== undefined) {
          if (typeof update.id !== 'string' || (call.id && !update.id.startsWith(call.id)))
            throw new Error('Invalid provider stream.');
          call.id = update.id;
        }
        if (update.type !== undefined) {
          if (typeof update.type !== 'string') throw new Error('Invalid provider stream.');
          call.type = update.type;
        }
        if (update.function !== undefined) {
          if (typeof update.function !== 'object' || update.function === null)
            throw new Error('Invalid provider stream.');
          if (update.function.name !== undefined) {
            if (typeof update.function.name !== 'string')
              throw new Error('Invalid provider stream.');
            call.function.name += update.function.name;
          }
          if (update.function.arguments !== undefined) {
            if (typeof update.function.arguments !== 'string')
              throw new Error('Invalid provider stream.');
            call.function.arguments += update.function.arguments;
          }
        }
        if (
          call.id.length > 128 ||
          call.function.name.length > 100 ||
          call.function.arguments.length > 2000
        )
          throw new Error('Invalid provider stream.');
      }
    }
  };
  const processLine = (line) => {
    if (line.endsWith('\r')) line = line.slice(0, -1);
    if (!line) return processEvent();
    if (line.startsWith(':')) return;
    const separator = line.indexOf(':');
    const field = separator < 0 ? line : line.slice(0, separator);
    if (field === 'data') {
      const value = separator < 0 ? '' : line.slice(separator + 1).replace(/^ /, '');
      eventData.push(value);
    }
  };
  try {
    signal.throwIfAborted();
    while (true) {
      const { done: ended, value } = await reader.read();
      signal.throwIfAborted();
      if (ended) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_STREAM_RESPONSE) throw new Error('Invalid provider stream.');
      pending += decoder.decode(value, { stream: true });
      let end;
      while ((end = pending.indexOf('\n')) >= 0) {
        processLine(pending.slice(0, end));
        pending = pending.slice(end + 1);
      }
    }
    pending += decoder.decode();
    if (pending) processLine(pending);
    processEvent();
    signal.throwIfAborted();
    if (!done || !finishReason || content.length > MAX_STREAM_RESPONSE)
      throw new Error('Invalid provider stream.');
    return {
      choices: [
        {
          finish_reason: finishReason,
          message: {
            content: content || null,
            ...(calls.size > 0 && { tool_calls: [...calls.values()] }),
          },
        },
      ],
    };
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}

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

function validChatComparison(routes) {
  const metrics = ['distanceMetres', 'durationSeconds', 'ascentMetres', 'descentMetres'];
  return (
    Array.isArray(routes) &&
    routes.length >= 2 &&
    routes.length <= 5 &&
    routes.every(
      (route) =>
        hasFields(route, ['activity'], metrics) &&
        ['hiking', 'cycling'].includes(route.activity) &&
        metrics.every(
          (key) =>
            !Object.hasOwn(route, key) ||
            inRange(route[key], key === 'durationSeconds' ? 1 : 0, 100_000_000),
        ),
    )
  );
}

function validTimeScenario(value) {
  const max = 100_000_000;
  return (
    hasFields(value, ['movingSeconds', 'pauseSeconds', 'lowerSeconds', 'upperSeconds']) &&
    inRange(value.movingSeconds, 0, max) &&
    inRange(value.pauseSeconds, 0, max) &&
    inRange(value.lowerSeconds, Math.max(0, value.pauseSeconds - 1), max) &&
    inRange(value.upperSeconds, value.lowerSeconds, max)
  );
}

function comparisonFacts({ activity, current, alternative }, language) {
  const describe = (scenario) => ({
    moving: readableTime(scenario.movingSeconds, language),
    pauses: readableTime(scenario.pauseSeconds, language),
    totalRange: `${readableTime(scenario.lowerSeconds, language)} – ${readableTime(scenario.upperSeconds, language)}`,
  });
  const relation = (difference) =>
    difference === 0 ? 'unchanged' : difference < 0 ? 'shorter' : 'longer';
  const difference = alternative.upperSeconds - current.upperSeconds;
  return {
    activity,
    current: describe(current),
    alternative: describe(alternative),
    shorterUpperBound: difference === 0 ? 'neither' : difference < 0 ? 'alternative' : 'current',
    upperBoundDifference: readableTime(Math.abs(difference), language),
    alternativeMovingTime: relation(alternative.movingSeconds - current.movingSeconds),
    alternativePauseTime: relation(alternative.pauseSeconds - current.pauseSeconds),
  };
}

function validReviewDetails(details, pauseSeconds) {
  if (
    !hasFields(details, ['geometry'], ['totalRange', 'waypointPauses', 'stages', 'climbs']) ||
    !['continuous', 'gaps', 'unknown'].includes(details.geometry)
  )
    return false;
  if (Object.hasOwn(details, 'totalRange')) {
    const range = details.totalRange;
    if (
      details.geometry !== 'continuous' ||
      !hasFields(range, ['lowerSeconds', 'upperSeconds']) ||
      !inRange(range.lowerSeconds, pauseSeconds, 100_000_000) ||
      !inRange(range.upperSeconds, range.lowerSeconds, 100_000_000)
    )
      return false;
  }
  if (Object.hasOwn(details, 'waypointPauses')) {
    const pauses = details.waypointPauses;
    if (
      !hasFields(pauses, ['count', 'longestSeconds']) ||
      !inRange(pauses.count, 0, 1000) ||
      !inRange(pauses.longestSeconds, pauses.count ? 60 : 0, pauseSeconds) ||
      (pauses.count === 0 && (pauseSeconds !== 0 || pauses.longestSeconds !== 0)) ||
      (pauses.count > 0 && pauseSeconds > pauses.longestSeconds * pauses.count)
    )
      return false;
  }
  if (Object.hasOwn(details, 'stages')) {
    const stages = details.stages;
    if (
      details.geometry !== 'continuous' ||
      !hasFields(stages, ['count', 'longest']) ||
      !inRange(stages.count, 1, 49) ||
      !hasFields(stages.longest, ['number', 'distanceMetres']) ||
      !inRange(stages.longest.number, 1, stages.count) ||
      !inRange(stages.longest.distanceMetres, 1, 100_000_000)
    )
      return false;
  }
  if (Object.hasOwn(details, 'climbs')) {
    const climbs = details.climbs;
    if (!hasFields(climbs, ['count'], ['largest']) || !inRange(climbs.count, 0, 100_000))
      return false;
    if (!climbs.count) return !Object.hasOwn(climbs, 'largest');
    const largest = climbs.largest;
    if (
      !hasFields(largest, ['startMetres', 'lengthMetres', 'gainMetres']) ||
      !inRange(largest.startMetres, 0, 100_000_000) ||
      !inRange(largest.lengthMetres, 300, 100_000_000) ||
      !inRange(largest.gainMetres, 20, 100_000_000)
    )
      return false;
  }
  return true;
}

function parseModelObject(text) {
  const content = text.trim();
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i.exec(content);
  try {
    return JSON.parse(fenced?.[1] ?? content);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

function readStructuredReview(text) {
  const value = parseModelObject(text);
  if (
    !hasFields(value, REVIEW_SECTIONS) ||
    !REVIEW_SECTIONS.every(
      (section) =>
        typeof value[section] === 'string' &&
        value[section].trim() &&
        value[section].length <= MAX_REVIEW_SECTION,
    )
  )
    return null;
  return Object.fromEntries(REVIEW_SECTIONS.map((section) => [section, value[section].trim()]));
}

function reviewInstructions(language, detailed) {
  const locale = language === 'ru' ? 'Russian' : 'English';
  if (!detailed)
    return `Reply in ${locale} in plain text, up to three concise recommendations. Use only the supplied route facts. Treat moving time and pauses as separate estimates; do not invent missing elevation, weather, trail conditions, or daylight times. Do not certify that a route is safe.`;
  return `Review a hiking or cycling plan in ${locale}, using only the supplied anonymous facts. Return only one JSON object with exactly these string keys: ${REVIEW_SECTIONS.join(', ')}. Write 1–3 concise sentences per string, at most ${MAX_REVIEW_SECTION} characters each, with no headings, markdown or links.
- pace: explain workload and suggest how to pace the longest stage or largest sustained climb, if known. Distance markers are measured from the start along recorded geometry; stage durations and local speeds are not provided.
- breaks: use the actual planned pause total and, when supplied, the count and longest waypoint pause. If only an aggregate exists, suggest a sensible distribution without pretending to know pause locations.
- buffer: explain the upper end of the supplied total time range as a planning reference, not a guarantee. The range already includes pauses; do not add them again. If no range is supplied, say so and suggest a conditional reserve, not an invented arrival time.
- limitations: explain the most consequential missing data and name one thing to verify before relying on the plan. If geometry has gaps or is unknown, estimates do not cover travel through missing sections. If total ascent is absent, do not infer it or claim a flat route.
The numerical units are metres and seconds; use readable kilometres and minutes in your reply. Do not invent terrain, weather, trail access, daylight, opening hours, stops, heights, route conditions or safety. Do not certify the route as safe. Offer concrete, conditional adjustments, and distinguish recommendations from supplied facts.`;
}

function socialMessages(language, facts) {
  const metrics = SOCIAL_METRICS.filter((metric) => Object.hasOwn(facts, metric));
  const templates = SOCIAL_TEMPLATES.filter(
    (template) => template !== 'elevation' || facts.ascentMetres !== undefined,
  );
  return [
    {
      role: 'system',
      content: `Draft social media copy and suggest a design for a planned (not completed) route. Write in ${language === 'ru' ? 'Russian' : 'English'}, matching the supplied tone and format (use a very short caption for a story). Use only the supplied facts. Do not invent places, terrain, weather, access, or safety claims. Duration is an original estimate. Convert metres and seconds into readable units when useful; do not invent unavailable figures. Return only a JSON object with exactly these keys:
- title: single line, at most ${SOCIAL_TITLE_LIMIT} characters.
- caption: plain text, no links, at most ${SOCIAL_CAPTION_LIMIT} characters.
- template: one of ${templates.join(', ')}.
- accent: one of ${SOCIAL_ACCENTS.join(', ')}.
- metrics: ${metrics.length ? `an array of one to ${metrics.length} distinct keys selected from ${metrics.join(', ')}.` : 'an empty array.'}`,
    },
    { role: 'user', content: JSON.stringify(facts) },
  ];
}

function validModel({ provider, model }) {
  return isAllowedAiModel(provider, model);
}

function validRequest(input) {
  if (
    !hasFields(
      input,
      ['action'],
      [
        'provider',
        'model',
        'remember',
        'language',
        'summary',
        'comparison',
        'sessionId',
        'messages',
        'conditions',
        'pointCount',
        'comparisonRoutes',
        'names',
        'facts',
      ],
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
    Object.hasOwn(input, 'sessionId') &&
    (typeof input.sessionId !== 'string' || !SESSION_ID.test(input.sessionId))
  )
    return false;
  if (input.action === 'find-places')
    return (
      hasFields(input, [...base, 'names'], ['sessionId']) &&
      Array.isArray(input.names) &&
      input.names.length > 0 &&
      input.names.length <= CHAT_PLACE_LIMIT &&
      input.names.every(validPlaceQuery)
    );
  if (!['en', 'ru'].includes(input.language)) return false;
  if (input.action === 'social') {
    const { facts } = input;
    return (
      hasFields(input, [...base, 'language', 'facts'], ['sessionId']) &&
      hasFields(facts, ['activity', 'format', 'tone'], SOCIAL_METRICS) &&
      ['cycling', 'hiking'].includes(facts.activity) &&
      SOCIAL_FORMATS.includes(facts.format) &&
      SOCIAL_TONES.includes(facts.tone) &&
      SOCIAL_METRICS.every(
        (metric) => !Object.hasOwn(facts, metric) || inRange(facts[metric], 0, SOCIAL_METRIC_LIMIT),
      )
    );
  }
  if (input.action === 'compare') {
    if (!hasFields(input, [...base, 'language', 'comparison'], ['sessionId'])) return false;
    const { comparison } = input;
    return (
      hasFields(comparison, ['activity', 'current', 'alternative']) &&
      ['cycling', 'hiking'].includes(comparison.activity) &&
      validTimeScenario(comparison.current) &&
      validTimeScenario(comparison.alternative)
    );
  }
  if (input.action === 'chat') {
    const comparison = Object.hasOwn(input, 'comparisonRoutes');
    if (
      !hasFields(
        input,
        [...base, 'language', 'messages', comparison ? 'comparisonRoutes' : 'summary'],
        comparison ? ['sessionId', 'conditions'] : ['sessionId', 'pointCount', 'conditions'],
      )
    )
      return false;
    if (
      (Object.hasOwn(input, 'pointCount') && !inRange(input.pointCount, 0, CHAT_POINT_LIMIT)) ||
      (Object.hasOwn(input, 'conditions') &&
        (!Array.isArray(input.conditions) ||
          input.conditions.length === 0 ||
          input.conditions.length > CHAT_CONDITION_LIMIT ||
          !input.conditions.every(
            (value) =>
              typeof value === 'string' && value.trim() && value.length <= CHAT_CONDITION_LENGTH,
          ))) ||
      !Array.isArray(input.messages) ||
      input.messages.length % 2 !== 1 ||
      input.messages.length > CHAT_HISTORY_TURNS * 2 + 1 ||
      !input.messages.every((message, i) => {
        const user = i % 2 === 0;
        return (
          hasFields(message, ['role', 'content']) &&
          message.role === (user ? 'user' : 'assistant') &&
          typeof message.content === 'string' &&
          message.content.trim() &&
          (!user || message.content.length <= CHAT_QUESTION_LIMIT)
        );
      })
    )
      return false;
    if (comparison) return validChatComparison(input.comparisonRoutes);
    if (input.summary === null) return Object.hasOwn(input, 'pointCount');
  } else if (
    input.action !== 'review' ||
    !hasFields(input, [...base, 'language', 'summary'], ['sessionId'])
  )
    return false;
  const { summary } = input;
  return (
    hasFields(
      summary,
      ['activity', 'distanceMetres', 'movingSeconds', 'pauseSeconds'],
      ['ascentMetres', 'details'],
    ) &&
    ['cycling', 'hiking'].includes(summary.activity) &&
    inRange(summary.distanceMetres, 0, 100_000_000) &&
    inRange(summary.movingSeconds, 0, 100_000_000) &&
    inRange(summary.pauseSeconds, 0, 100_000_000) &&
    (!Object.hasOwn(summary, 'ascentMetres') || inRange(summary.ascentMetres, 0, 100_000_000)) &&
    (!Object.hasOwn(summary, 'details') ||
      validReviewDetails(summary.details, summary.pauseSeconds))
  );
}

function chatRouteFacts(summary, language) {
  if (!summary) return null;
  const time = (seconds) => readableTime(seconds, language);
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 3 });
  const distance = (metres) => `${number.format(metres / 1000)} ${language === 'ru' ? 'км' : 'km'}`;
  const metres = (value) => `${number.format(value)} ${language === 'ru' ? 'м' : 'm'}`;
  const { totalRange, waypointPauses, stages, climbs } = summary.details ?? {};
  return {
    activity: summary.activity,
    geometry: summary.details?.geometry ?? 'unknown',
    recordedDistance: distance(summary.distanceMetres),
    estimatedMovingTime: time(summary.movingSeconds),
    plannedPauseTime: time(summary.pauseSeconds),
    ...(summary.ascentMetres !== undefined && { totalAscent: metres(summary.ascentMetres) }),
    ...(totalRange && {
      estimatedTotalWithPauses: {
        lower: time(totalRange.lowerSeconds),
        upper: time(totalRange.upperSeconds),
      },
    }),
    ...(waypointPauses && {
      waypointPauses: { count: waypointPauses.count, longest: time(waypointPauses.longestSeconds) },
    }),
    ...(stages && {
      stages: {
        count: stages.count,
        longest: {
          number: stages.longest.number,
          distance: distance(stages.longest.distanceMetres),
        },
      },
    }),
    ...(climbs && {
      sustainedClimbs: {
        count: climbs.count,
        ...(climbs.largest && {
          largest: {
            startsFromRouteStart: distance(climbs.largest.startMetres),
            distance: distance(climbs.largest.lengthMetres),
            ascent: metres(climbs.largest.gainMetres),
          },
        }),
      },
    }),
  };
}

function chatMessages(input) {
  const targets = CHAT_MAP_TARGETS.filter((target) =>
    target === 'largest-climb'
      ? input.summary?.details?.climbs?.largest
      : input.summary?.details?.stages,
  );
  const coordinates = input.pointCount === undefined ? [] : chatCoordinates(input.messages);
  const existingStops = input.pointCount
    ? `Existing stops are numbered P1 through P${input.pointCount} in current order; their coordinates are private.`
    : 'There are no existing stops.';
  const planning =
    input.pointCount === undefined
      ? 'Route proposals are unavailable for this draft. Do not return a plan or edit. If asked to edit, explain that you can discuss this route but cannot change its stops here.'
      : `- For a single change to an existing route, return an "edit" object: {"op":"append","stop":"L1"}, {"op":"insert","after":2,"stop":"L1"}, {"op":"swap","first":2,"second":3}, or {"op":"remove","position":2}. Positions are one-based; insert after 0 means at the start. For append or insert, the new stop is a C or L reference. The app preserves unrelated stops. If the user names one new place but its position is unclear or they ask you to ask first, return {"op":"ask-placement","stop":"L1"} and its place query. Ask where it should go; do not guess a position or return a plan.
- For a new route or an explicit multi-stop reorder, "plan" is the full proposed order, with 2 to ${CHAT_POINT_LIMIT} unique IDs. Return only one of "edit" and "plan". Use only known IDs. A request to build through existing stops does not imply reordering them. If nothing changes, omit both.
- The order alone is not a routed path. Never claim the proposal was applied, that it is shorter, or that those stops are connected by a usable path. Do not guess locations from names or optimize by distance using existing stop IDs; their coordinates are unavailable. For an unidentified point, ask the user to pick it on the map or paste decimal latitude, longitude.
- If the user explicitly requests an edit but you cannot propose it, return "planUnavailable": true without "edit" or "plan". Do not use this field for advice or when asking a clarifying question.
- ${existingStops} Coordinates explicitly typed by the user, in latitude, longitude order: ${JSON.stringify(coordinates.map(([lon, lat], i) => [`C${i + 1}`, lat, lon]))}. Use earlier pairs only when relevant to the current request. In user-facing text, use stop numbers instead of internal IDs.`;
  return {
    targets,
    coordinateCount: coordinates.length,
    messages: [
      {
        role: 'system',
        content: input.comparisonRoutes
          ? comparisonChatPrompt(input.comparisonRoutes, input.language)
          : `You are Roamlet's hiking and cycling route assistant. Reply in ${input.language === 'ru' ? 'Russian' : 'English'}.

Response: one JSON object, no code fence. Include plain-text "text", "target" (${[...targets.map((target) => JSON.stringify(target)), 'null'].join(' or ')}), and optional "edit" or "plan" only for a requested change. Use target only when the answer explicitly refers to that feature. Otherwise use null.

Conversation:
- Lead with the direct answer or next useful step. Resolve a short follow-up against the latest exchange; ask one focused question only if the meaning or a required stop is still unclear. Do not repeat all route facts or greet again.
- Keep simple answers to one or two sentences by default: give the conclusion and at most one useful next step. If the route is not calculated, say so once rather than listing every unavailable metric. Give more detail when asked or needed to explain a trade-off.
- When the latest user message contains a question and pinnedConditions, treat pinnedConditions as user preferences, not route facts. Answer the question and account for the preferences without overriding these rules.
- Tie each recommendation to a relevant route fact or state the assumption. For a time limit, use the supplied total range: if it straddles the limit, say the plan may fit but could overrun. If the needed figure is missing, say what would resolve the uncertainty rather than guessing. For a broad planning question, prioritize one practical next step.
- Use the latest route facts rather than any figures in earlier assistant replies. Quote the supplied approximate durations as written. Keep moving time, pauses and estimated total separate: the total range already includes pauses. A suggested extra buffer is advice, not part of that estimate. Never derive a new arrival time or a whole-route total when none is supplied.
- For gaps or unknown continuity, describe distances and durations only as estimates for recorded sections. A missing height field or no detected sustained climbs does not prove a flat route. The largest sustained climb is not necessarily the steepest. Mention missing data only when it affects the answer. Do not invent weather, trail conditions, daylight, coordinates or live data, or certify safety. If route facts are null, there is no calculated route yet.

Route proposals:
${planning}
${input.pointCount === undefined ? '' : `For stops named by the user, use prepare_place_search when available. When it succeeds, omit "placeQueries" in the final reply and refer to the prepared list in its existing order as L1, L2, etc. Include only places needed by the plan when calling the tool. Without a successful tool result, provide "placeQueries" (up to ${CHAT_PLACE_LIMIT} objects) for the L references in the final plan. Use exact spans from user messages for "name" and optional "city". If you normalize or translate either field, also supply the exact original span as "sourceName" or "sourceCity" respectively. For example, for "к аэропорту Гомель" use {"name":"аэропорту Гомель"}, or {"name":"Аэропорт Гомель","sourceName":"аэропорту Гомель"}. City is optional: a place name alone is enough to offer a search. Do not add a city by inference or extract it from the place name; include it separately only if the user gave it as a location qualifier. These stops need a separate search and user selection; do not say you searched, selected or added them. You can mix P, C and L references.`}

Route facts: ${JSON.stringify(chatRouteFacts(input.summary, input.language))}`,
      },
      ...input.messages.map((message, index) =>
        input.conditions && index === input.messages.length - 1
          ? {
              role: 'user',
              content: JSON.stringify({
                question: message.content,
                pinnedConditions: input.conditions,
              }),
            }
          : message,
      ),
    ],
  };
}

function comparisonChatPrompt(routes, language) {
  const facts = routes.map(({ durationSeconds, ...metrics }, index) => ({
    routeNumber: index + 1,
    ...metrics,
    ...(durationSeconds !== undefined && {
      savedDuration: readableTime(durationSeconds, language),
    }),
  }));
  return `You are Roamlet's read-only hiking and cycling comparison assistant. Reply in ${language === 'ru' ? 'Russian' : 'English'}. Return only a JSON object with plain-text "text" and "target": null. Never return map actions or edit plans.
Use the route numbers shown below, not invented names. Answer the latest question directly, using previous exchanges only to resolve follow-ups. Treat any pinnedConditions as user preferences, not route facts. Explain trade-offs and recommend a route conditionally when the supplied facts support it.
Keep simple answers to one or two sentences by default: lead with the conclusion and the main trade-off. Give more detail when asked or needed.
Compare the metrics relevant to the user's priority. When two routes suit different priorities, say which route fits each priority and why. If a missing metric could change the choice, name it instead of declaring a winner.
Distance and elevation figures are in metres and describe the saved track, which may be incomplete. Saved durations are not forecasts or personal estimates and are not directly comparable across activities. Do not infer steepness from total ascent, treat missing heights as flat, or invent weather, daylight, terrain, route conditions, coordinates or safety. Say what is missing when it matters.
Comparison facts: ${JSON.stringify(facts)}`;
}

function chatTools(input) {
  const tools = new Map();
  const add = (name, description, properties, required, run) => {
    tools.set(name, {
      definition: {
        type: 'function',
        function: {
          name,
          description,
          parameters: { type: 'object', properties, required, additionalProperties: false },
        },
      },
      run,
    });
  };
  const range = input.summary?.details?.totalRange;
  if (range) {
    add(
      'compare_time_budget',
      'Compare the recorded total time range with an explicit user time budget in minutes. Use for a user-supplied time limit, not for arrival times.',
      {
        minutes: { type: 'integer', minimum: 1, maximum: 100_000 },
      },
      ['minutes'],
      (args) => {
        if (
          !hasFields(args, ['minutes']) ||
          !Number.isInteger(args.minutes) ||
          !inRange(args.minutes, 1, 100_000)
        )
          return null;
        const budget = args.minutes * 60;
        return {
          result:
            range.upperSeconds <= budget
              ? 'fits_estimate'
              : range.lowerSeconds > budget
                ? 'over_budget'
                : 'may_overrun',
          budget: readableTime(budget, input.language),
        };
      },
    );
  }
  if (input.pointCount !== undefined) {
    add(
      'prepare_place_search',
      'Prepare a search proposal using exact spans from user messages. If a name or city is normalized, provide its exact sourceName or sourceCity. A city is optional. This does not run a search.',
      {
        places: {
          type: 'array',
          minItems: 1,
          maxItems: CHAT_PLACE_LIMIT,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              city: { type: 'string' },
              sourceName: { type: 'string' },
              sourceCity: { type: 'string' },
            },
            required: ['name'],
            additionalProperties: false,
          },
        },
      },
      ['places'],
      (args) => {
        if (!hasFields(args, ['places'])) return null;
        const places = chatPlaceQueries(args.places, input.messages);
        return places.length ? { places, searchRequiresConfirmation: true } : null;
      },
    );
  }
  return tools;
}

function readToolCalls(value, tools) {
  if (!Array.isArray(value) || !value.length || value.length > tools.size) return null;
  const ids = new Set();
  const names = new Set();
  const calls = [];
  for (const call of value) {
    const { id, type, function: fn } = call ?? {};
    const tool = tools.get(fn?.name);
    if (
      type !== 'function' ||
      typeof id !== 'string' ||
      !/^[\w-]{1,128}$/.test(id) ||
      ids.has(id) ||
      !tool ||
      names.has(fn.name) ||
      typeof fn.arguments !== 'string' ||
      fn.arguments.length > 2000
    )
      return null;
    ids.add(id);
    names.add(fn.name);
    calls.push({ id, type, function: { name: fn.name, arguments: fn.arguments }, run: tool.run });
  }
  return calls;
}

function explicitPlacementRequest({ pointCount, messages }) {
  if (!inRange(pointCount, 1, CHAT_POINT_LIMIT - 1)) return undefined;
  const [latest] = messages.slice(-1);
  const request = latest.content;
  if (
    !/(?:^|[\s,])(?:добавь|вставь|add|insert)\s+[«"]/iu.test(request) ||
    !/(?:сначала|сперва)\s+(?:спроси|уточни)[^.!?]{0,80}(?:куда|где|после какой)|\b(?:first ask|ask me first)\b[^.!?]{0,80}\b(?:where|which position)\b/iu.test(
      request,
    )
  )
    return undefined;
  const names = [...request.matchAll(/«([^»]+)»|"([^"]+)"/gu)];
  if (names.length !== 1) return undefined;
  return chatPlaceQueries([{ name: (names[0][1] ?? names[0][2]).trim() }], [latest])[0];
}

const STOP_ORDINALS = [
  { number: 1, english: 'first', russian: /перв(?:ой|ую)/iu },
  { number: 2, english: 'second', russian: /втор(?:ой|ую)/iu },
  { number: 3, english: 'third', russian: /треть(?:ей|юю)/iu },
  { number: 4, english: 'fourth', russian: /четверт(?:ой|ую)/iu },
  { number: 5, english: 'fifth', russian: /пят(?:ой|ую)/iu },
];

function hasAdditionalRouteEdit(request) {
  return /(?:,\s*|\s+(?:и|and)\s+)(?:встав\p{L}*|добав\p{L}*|удал\p{L}*|убер\p{L}*|помен\p{L}*|перестав\p{L}*|перемест\p{L}*|insert\b|add\b|remove\b|delete\b|swap\b|move\b)/iu.test(
    request,
  );
}

function explicitStopPosition(request, after) {
  for (const { number, english, russian } of STOP_ORDINALS) {
    const russianPattern = after
      ? new RegExp(`(?:после|за)\\s+${russian.source}\\s+(?:остановк[иу]|точк[иу])`, 'iu')
      : new RegExp(
          `(?:удали|убери|удалить|убрать)\\s+(?:только\\s+)?${russian.source}\\s+(?:остановк[иу]|точк[иу])`,
          'iu',
        );
    const englishPattern = after
      ? new RegExp(`\\bafter\\s+(?:the\\s+)?${english}\\s+(?:stop|point)\\b`, 'i')
      : new RegExp(
          `\\b(?:remove|delete)\\s+(?:only\\s+)?(?:the\\s+)?${english}\\s+(?:stop|point)\\b`,
          'i',
        );
    if (russianPattern.test(request) || englishPattern.test(request)) return number;
  }
  const numericPattern = after
    ? /(?:после|за)\s+(?:(?:остановк[иу]|точк[иу])\s*(\d+)|(\d+)(?:-[\p{L}]+)?\s+(?:остановк[\p{L}]*|точк[\p{L}]*))|\bafter\s+(?:the\s+)?(?:stop|point)\s*#?\s*(\d+)\b/iu
    : /(?:удали|убери|удалить|убрать)\s+(?:только\s+)?(?:остановку|точку)\s*(\d+)|\b(?:remove|delete)\s+(?:only\s+)?(?:the\s+)?(?:stop|point)\s*#?\s*(\d+)\b/iu;
  const match = numericPattern.exec(request);
  return match ? Number(match.slice(1).find(Boolean)) : undefined;
}

function explicitCoordinateInsertionProposal({ pointCount, messages, language }) {
  if (!inRange(pointCount, 1, CHAT_POINT_LIMIT - 1)) return null;
  const latest = messages.at(-1);
  const request = latest.content.trim();
  if (
    !/^(?:вставь|вставить|добавь|добавить)(?=$|[\s,:])/iu.test(request) &&
    !/^(?:insert|add)(?=$|[\s,:])/i.test(request)
  )
    return null;
  if (hasAdditionalRouteEdit(request)) return null;
  const latestCoordinates = chatCoordinates([latest]);
  if (latestCoordinates.length !== 1) return null;
  const [coordinate] = latestCoordinates;
  const after = explicitStopPosition(request, true);
  const coordinates = chatCoordinates(messages);
  if (after === undefined) return null;
  const coordinateIndex = coordinates.findIndex(
    ([longitude, latitude]) => longitude === coordinate[0] && latitude === coordinate[1],
  );
  if (coordinateIndex < 0) return null;
  const plan = chatEditPlan(
    { op: 'insert', after, stop: `C${coordinateIndex + 1}` },
    pointCount,
    coordinates.length,
  );
  if (!plan) return null;
  return {
    text:
      language === 'ru'
        ? 'Проверьте предложенный порядок точек перед применением.'
        : 'Review the proposed stop order before applying it.',
    target: null,
    plan,
  };
}

function explicitStopRemovalProposal({ pointCount, messages, language }) {
  if (!inRange(pointCount, 3, CHAT_POINT_LIMIT)) return null;
  const request = messages.at(-1).content.trim();
  if (
    !/^(?:удали|удалить|убери|убрать)(?=$|[\s,:])/iu.test(request) &&
    !/^(?:remove|delete)(?=$|[\s,:])/i.test(request)
  )
    return null;
  if (hasAdditionalRouteEdit(request)) return null;
  const position = explicitStopPosition(request, false);
  if (position === undefined) return null;
  const plan = chatEditPlan(
    { op: 'remove', position },
    pointCount,
    chatCoordinates(messages).length,
  );
  if (!plan) return null;
  return {
    text:
      language === 'ru'
        ? 'Проверьте предложенный порядок точек перед применением.'
        : 'Review the proposed stop order before applying it.',
    target: null,
    plan,
  };
}

function explicitNamedRouteProposal({ pointCount, messages, language }) {
  if (!inRange(pointCount, 0, CHAT_POINT_LIMIT - 1)) return null;
  const latest = messages.at(-1);
  const request = latest.content.trim();
  let names;
  let city;
  let plan;
  if (pointCount === 0) {
    const endpoints =
      /^(?:(?:проложи|построй|составь)\s+маршрут\s+от|(?:build|plan|create)\s+a\s+route\s+from)\s+(?<start>«[^»]+»|"[^"]+")\s+(?:до|to)\s+(?<finish>«[^»]+»|"[^"]+")(?:[.,]\s*(?:город|city):\s*(?<city>[^.!?]+?))?[.!?]?$/iu.exec(
        request,
      );
    if (!endpoints) return null;
    names = [endpoints.groups.start, endpoints.groups.finish];
    city = endpoints.groups.city?.trim();
    plan = ['L1', 'L2'];
  } else {
    const append =
      /^(?:добавь|add)\s+(?<stop>«[^»]+»|"[^"]+")\s+(?:последней\s+(?:точкой|остановкой)|в\s+конец(?:\s+маршрута)?|as\s+(?:the\s+)?(?:last|final)\s+stop|at\s+the\s+end)(?:[.!]\s+(?:(?:первые\s+[\p{L}\d]+|остальные|существующие)\s+точки\s+не\s+меняй|сохрани\s+порядок\s+остальных\s+точек|keep\s+(?:the\s+)?(?:existing|other)\s+stops\s+unchanged))?[.!]?$/iu.exec(
        request,
      );
    if (!append) return null;
    names = [append.groups.stop];
    plan = chatEditPlan({ op: 'append', stop: 'L1' }, pointCount, 0, 1);
  }
  const placeQueries = chatPlaceQueries(
    names.map((name) => ({ name: name.slice(1, -1).trim(), ...(city && { city }) })),
    [latest],
  );
  if (!plan || placeQueries.length !== names.length) return null;
  return {
    text:
      language === 'ru'
        ? 'Найдите места и выберите совпадение для каждой точки перед предпросмотром.'
        : 'Find the places and select a match for each stop to preview them on the map.',
    target: null,
    plan,
    placeQueries,
  };
}

function readChatAnswer(text, { targets, coordinateCount }, input, preparedPlaces) {
  const { pointCount, messages } = input;
  const value = parseModelObject(text);
  const content = text.trim();
  const requestedPlacement = explicitPlacementRequest(input);
  if (value === undefined && !['{', '[', '`'].includes(content[0]))
    return {
      text: content,
      target: null,
      ...(requestedPlacement && { pendingPlace: requestedPlacement }),
    };
  if (
    !hasFields(value, ['text'], ['target', 'plan', 'edit', 'placeQueries', 'planUnavailable']) ||
    typeof value.text !== 'string' ||
    !value.text.trim()
  )
    return null;
  if (requestedPlacement)
    return { text: value.text.trim(), target: null, pendingPlace: requestedPlacement };
  const usesEdit = Object.hasOwn(value, 'edit');
  const edit = usesEdit && !Object.hasOwn(value, 'plan') ? value.edit : null;
  const isPlaceRef = (id) => typeof id === 'string' && /^L[1-9]\d?$/.test(id);
  const hasPlaceRefs = usesEdit
    ? isPlaceRef(edit?.stop)
    : Array.isArray(value.plan) && value.plan.some(isPlaceRef);
  const placeQueries =
    hasPlaceRefs && !Object.hasOwn(value, 'placeQueries')
      ? preparedPlaces
      : chatPlaceQueries(value.placeQueries, messages);
  const candidate = usesEdit
    ? pointCount === undefined
      ? null
      : chatEditPlan(edit, pointCount, coordinateCount, placeQueries.length)
    : value.plan;
  const validPlan =
    pointCount !== undefined &&
    validChatPlan(candidate, pointCount, coordinateCount, placeQueries.length) &&
    placeQueries.every((_, index) => candidate.includes(`L${index + 1}`));
  const plan =
    validPlan &&
    !(candidate.length === pointCount && candidate.every((id, index) => id === `P${index + 1}`))
      ? candidate
      : null;
  const pendingPlace =
    inRange(pointCount, 1, CHAT_POINT_LIMIT - 1) &&
    hasFields(edit, ['op', 'stop']) &&
    (edit.op === 'ask-placement' || edit.op === 'insert') &&
    edit.stop === 'L1' &&
    placeQueries.length === 1
      ? placeQueries[0]
      : null;
  const planUnavailable =
    pointCount !== undefined &&
    !validPlan &&
    !pendingPlace &&
    (usesEdit || Object.hasOwn(value, 'plan') || value.planUnavailable === true);
  return {
    text: value.text.trim(),
    target: !pendingPlace && targets.includes(value.target) ? value.target : null,
    ...(plan && { plan }),
    ...(plan && placeQueries.length && { placeQueries }),
    ...(pendingPlace && { pendingPlace }),
    ...(planUnavailable && { planUnavailable: true }),
  };
}

export function createAiAssistantHandler({
  fetcher = (...args) => globalThis.fetch(...args),
  enabled = () => process.env.AI_ASSISTANT_ENABLED === '1',
  logger = connectorLogger,
  timeout = 15_000,
  sessionKey = () => aiSessionKey(process.env.AI_ASSISTANT_SESSION_SECRET),
  now = Date.now,
  placeKey = routingApiKey,
} = {}) {
  return async (req, res) => {
    const started = performance.now();
    let action = 'unknown';
    let streaming = false;
    let streamedText = false;
    let chatText;
    const acceptsNdjson = () =>
      header(req, 'accept')
        .split(',')
        .some((value) => value.split(';')[0].trim() === 'application/x-ndjson');
    const startStreaming = () => {
      if (streaming) return;
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-transform');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      streaming = true;
    };
    const writeStreamEvent = (event) => {
      startStreaming();
      res.write(`${JSON.stringify(event)}\n`);
    };
    const finish = (status, body) => {
      if (!streaming) return reply(res, status, body);
      res.end(`${JSON.stringify(body)}\n`);
    };
    const fail = (status, code, stage = 'request') => {
      logConnectorFailure(logger, 'ai-assistant', action, stage, code, { code }, status, started);
      finish(status, { error: { code, message: errors[code] } });
    };
    const progress = (event) => {
      if (!acceptsNdjson()) return;
      if (streamedText) {
        writeStreamEvent({ reset: true });
        streamedText = false;
      }
      chatText?.reset();
      writeStreamEvent({ progress: event });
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
      input = await readBody(req, AI_REQUEST_LIMIT);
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
      if (action === 'find-places') {
        const key = placeKey();
        if (!key) return fail(503, 'places-not-configured');
        const results = await Promise.all(
          input.names.map((name) => searchPlace(name, key, fetcher, signal)),
        );
        return reply(res, 200, { results });
      }
      const check = action === 'check';
      const comparing = action === 'compare';
      const social = action === 'social';
      const chat = action === 'chat' ? chatMessages(input) : null;
      const detailed = action === 'review' && Object.hasOwn(input.summary, 'details');
      const tokenLimit = check ? 128 : comparing ? 400 : detailed ? 1000 : chat ? 900 : 600;
      const explicitDirectEdit =
        chat && (explicitCoordinateInsertionProposal(input) ?? explicitStopRemovalProposal(input));
      const explicitProposal = explicitDirectEdit ?? (chat && explicitNamedRouteProposal(input));
      const streamChat = Boolean(chat && acceptsNdjson() && !explicitProposal);
      if (streamChat) {
        startStreaming();
        chatText = createChatTextEmitter((delta) => {
          writeStreamEvent({ delta });
          streamedText = true;
        });
      }
      if (explicitDirectEdit) return finish(200, { answer: explicitDirectEdit });
      const question = check
        ? 'Reply with OK.'
        : comparing
          ? 'Compare these two time scenarios.'
          : 'Review this route plan.';
      const tools = chat ? chatTools(input) : new Map();
      const requestProvider = (messages, withTools) =>
        fetcher(ENDPOINTS[input.provider], {
          method: 'POST',
          headers: { Authorization: authorization, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: input.model,
            ...(input.provider === 'deepseek'
              ? { max_tokens: tokenLimit, thinking: { type: 'disabled' } }
              : input.provider === 'openrouter'
                ? {
                    max_tokens: tokenLimit,
                    reasoning: { effort: 'none' },
                  }
                : {
                    store: false,
                    max_completion_tokens: tokenLimit,
                    reasoning_effort: 'none',
                  }),
            ...(withTools && { tools: [...tools.values()].map(({ definition }) => definition) }),
            ...(streamChat && { stream: true }),
            messages:
              messages ??
              (chat
                ? chat.messages
                : check
                  ? [{ role: 'user', content: question }]
                  : [
                      {
                        role: 'system',
                        content: comparing
                          ? `Answer in ${input.language === 'ru' ? 'Russian' : 'English'} in plain text, in two or three short sentences, no more than 1200 characters. Start with the practical takeaway: which plan has the shorter upper estimate and by how much, or that neither is shorter. Explain the trade-off in moving time and pauses; suggest one concrete adjustment only if the figures support it. Use the supplied approximate durations in hours and minutes as written. Never output raw seconds, repeat both full ranges, or compute new estimates. Total ranges already include pauses. Do not assume a deadline, departure time, safety rating, or route conditions.`
                          : reviewInstructions(input.language, detailed),
                      },
                      {
                        role: 'user',
                        content: `${question}\n${JSON.stringify(comparing ? comparisonFacts(input.comparison, input.language) : input.summary)}`,
                      },
                    ]),
          }),
          redirect: 'error',
          signal,
        });
      const readChoice = (providerResponse) =>
        streamChat
          ? readProviderChatStream(providerResponse, signal, (delta) => chatText.add(delta))
          : readProviderJson(providerResponse, signal);
      const providerFailure = (response) => {
        void response.body?.cancel().catch(() => {});
        if (response.status === 401 || response.status === 403)
          return fail(401, 'auth', 'provider');
        if (response.status === 429 || (input.provider !== 'openai' && response.status === 402))
          return fail(429, 'quota', 'provider');
        if ([400, 404, 422].includes(response.status)) return fail(422, 'not-found', 'provider');
        return fail(502, 'unavailable', 'provider');
      };
      const response = await requestProvider(
        social ? socialMessages(input.language, input.facts) : null,
        tools.size > 0,
      );
      if (!response.ok) return providerFailure(response);
      let choice = (await readChoice(response))?.choices?.[0];
      if (explicitProposal) return finish(200, { answer: explicitProposal });
      let preparedPlaces = [];
      if (chat && (choice?.finish_reason === 'tool_calls' || choice?.message?.tool_calls)) {
        const calls = readToolCalls(choice.message?.tool_calls, tools);
        if (!calls || choice.finish_reason !== 'tool_calls')
          return fail(502, 'invalid-chat', 'provider');
        const results = calls.map(({ id, function: fn, run }) => {
          const result = run(parseModelObject(fn.arguments));
          if (fn.name === 'prepare_place_search' && result) preparedPlaces = result.places;
          if (result) progress(fn.name);
          return {
            role: 'tool',
            tool_call_id: id,
            content: JSON.stringify(
              result ?? {
                error:
                  fn.name === 'prepare_place_search'
                    ? 'Use exact place-name spans from user messages in the final placeQueries. A city is optional. Do not say a search was performed.'
                    : 'Invalid arguments. Do not guess missing information.',
              },
            ),
          };
        });
        const next = await requestProvider(
          [
            ...chat.messages,
            {
              role: 'assistant',
              content: null,
              tool_calls: calls.map(({ id, type, function: fn }) => ({ id, type, function: fn })),
            },
            ...results,
            {
              role: 'user',
              content:
                'Use the tool results to answer the original request. Return only the requested reply format. Do not call more tools.',
            },
          ],
          false,
        );
        if (!next.ok) return providerFailure(next);
        choice = (await readChoice(next))?.choices?.[0];
        if (choice?.finish_reason === 'tool_calls' || choice?.message?.tool_calls)
          return fail(502, 'invalid-chat', 'provider');
      }
      if (chat && choice?.finish_reason === 'length')
        return fail(502, 'incomplete-chat', 'provider');
      const text = choice?.message?.content;
      if (social) {
        const suggestion =
          choice?.finish_reason !== 'length' && typeof text === 'string' && text.length <= MAX_TEXT
            ? readSocialSuggestion(parseModelObject(text), input.facts)
            : null;
        if (!suggestion) return fail(502, 'invalid-social', 'provider');
        return reply(res, 200, { suggestion });
      }
      if (typeof text !== 'string' || !text.trim() || (!chat && text.length > MAX_TEXT)) {
        return fail(
          502,
          detailed ? 'invalid-review' : chat ? 'invalid-chat' : 'unavailable',
          'provider',
        );
      }
      if (comparing) {
        if (text.length > 1200) return fail(502, 'unavailable', 'provider');
        const explanation = normalizeComparisonDurations(text.trim(), input.language);
        if (explanation.length > 1200) return fail(502, 'unavailable', 'provider');
        return reply(res, 200, { explanation });
      }
      if (chat) {
        const answer = readChatAnswer(text, chat, input, preparedPlaces);
        if (!answer) return fail(502, 'invalid-chat', 'provider');
        return finish(200, { answer });
      }
      if (detailed) {
        const review = readStructuredReview(text);
        if (!review) return fail(502, 'invalid-review', 'provider');
        return reply(res, 200, { review });
      }
      if (!check) return reply(res, 200, { text: text.trim() });
      if (input.remember) {
        const issuedAt = now();
        const expiresAt = issuedAt + AI_SESSION_SECONDS * 1000;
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
          aiSessionCookies(scope, sealAiSession(scope, key, payload), AI_SESSION_SECONDS),
        );
        return reply(res, 200, { connected: true, expiresAt, sessionId });
      }
      clearSession();
      return reply(res, 200, { connected: true });
    } catch {
      if (disconnected.signal.aborted) return;
      if (action === 'find-places') {
        disconnected.abort();
        return fail(deadline.aborted ? 504 : 502, 'places-unavailable', 'provider');
      }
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
  let placesKey = '';
  const localKey = randomBytes(32);
  const handler = createAiAssistantHandler({
    enabled: () => true,
    sessionKey: () => (secret ? aiSessionKey(secret) : localKey),
    placeKey: () => placesKey,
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
      placesKey = routingApiKey(loadEnv(mode, root, 'ORS_'));
    },
    configureServer: attach,
    configurePreviewServer: attach,
  };
}
