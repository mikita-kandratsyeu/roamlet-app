import { performance } from 'node:perf_hooks';
import { validPlaceQuery } from '../shared/ai-chat.mjs';
import { connectorLogger, logConnectorFailure } from './connector-logging.mjs';
import { routingApiKey } from './routing-config.mjs';
import { RequestError } from './routing-contract.mjs';
import { header, readBody, reply, sameOrigin } from './routing-http.mjs';

const PLACE_ENDPOINT = 'https://api.heigit.org/pelias/v1/search';
const MAX_RESPONSE = 32 * 1024;

export async function searchPlace(name, key, fetcher, signal) {
  const endpoint = new URL(PLACE_ENDPOINT);
  endpoint.searchParams.set('text', name);
  endpoint.searchParams.set('size', '10');
  const response = await fetcher(endpoint, {
    headers: { Authorization: key },
    redirect: 'error',
    signal,
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw new Error('Place provider rejected search.');
  }
  const data = await readProviderJson(response, signal);
  if (!Array.isArray(data?.features)) throw new Error('Place provider returned an invalid result.');
  const hasNumber = /\d/.test(name);
  const matches = data.features.slice(0, 10).flatMap((feature, index) => {
    const label = feature?.properties?.label;
    const coordinates = feature?.geometry?.coordinates;
    if (
      typeof label !== 'string' ||
      !label.trim() ||
      label.length > 200 ||
      feature?.geometry?.type !== 'Point' ||
      !Array.isArray(coordinates) ||
      coordinates.length !== 2 ||
      !Number.isFinite(coordinates[0]) ||
      !Number.isFinite(coordinates[1]) ||
      Math.abs(coordinates[0]) > 180 ||
      Math.abs(coordinates[1]) > 90
    )
      return [];
    return [
      {
        label: label.trim(),
        coordinate: coordinates,
        isAddress: feature.properties.layer === 'address',
        index,
      },
    ];
  });
  if (data.features.length && !matches.length)
    throw new Error('Place provider returned no valid match data.');
  if (hasNumber)
    matches.sort(
      (first, second) =>
        Number(second.isAddress) - Number(first.isAddress) || first.index - second.index,
    );
  return matches.slice(0, 4).map(({ label, coordinate }) => ({ label, coordinate }));
}

export async function readProviderJson(response, signal) {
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

export function createPlaceSearchHandler({
  fetcher = (...args) => globalThis.fetch(...args),
  getApiKey = routingApiKey,
  logger = connectorLogger,
  timeout = 15_000,
} = {}) {
  return async (req, res) => {
    const started = performance.now();
    const fail = (status, code, message, stage = 'request') => {
      logConnectorFailure(logger, 'ors', 'place-search', stage, code, { code }, status, started);
      return reply(res, status, { error: { code, message } });
    };
    const invalid = 'Invalid place search request.';
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return fail(405, 'invalid-data', invalid);
    }
    if (!header(req, 'origin') || !sameOrigin(req) || header(req, 'x-roamlet-request') !== '1')
      return fail(403, 'permission', invalid);
    if (!/^application\/json\s*(?:;|$)/i.test(header(req, 'content-type')))
      return fail(415, 'invalid-data', invalid);
    let body;
    try {
      body = await readBody(req);
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      return fail(error.status, error.status === 413 ? 'too-large' : 'invalid-data', invalid);
    }
    if (!body || Object.keys(body).length !== 1 || !validPlaceQuery(body.query))
      return fail(400, 'invalid-data', invalid);
    const key = getApiKey();
    if (!key) return fail(503, 'places-not-configured', 'Place search is not configured.');
    const disconnected = new AbortController();
    const deadline = AbortSignal.timeout(timeout);
    const signal = AbortSignal.any([disconnected.signal, deadline]);
    const onClose = () => disconnected.abort();
    res.once('close', onClose);
    try {
      if (res.destroyed) return;
      const matches = await searchPlace(body.query, key, fetcher, signal);
      return reply(res, 200, { matches });
    } catch {
      if (disconnected.signal.aborted) return;
      return fail(
        deadline.aborted ? 504 : 502,
        'places-unavailable',
        'The place provider could not complete the search.',
        'provider',
      );
    } finally {
      res.removeListener('close', onClose);
    }
  };
}

export const placeSearchHandler = createPlaceSearchHandler();
