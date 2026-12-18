import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { createPlaceSearchHandler } from './place-search.mjs';

async function request(handler, body, headers = {}) {
  const res = new EventEmitter();
  const responseHeaders = new Map();
  let result;
  res.setHeader = (name, value) => responseHeaders.set(name, value);
  res.end = (value) => {
    result = JSON.parse(value);
  };
  await handler(
    {
      method: 'POST',
      headers: {
        host: 'roamlet.test',
        origin: 'https://roamlet.test',
        'x-forwarded-proto': 'https',
        'x-roamlet-request': '1',
        'content-type': 'application/json',
        ...headers,
      },
      body,
    },
    res,
  );
  assert.match(responseHeaders.get('X-Request-Id'), /^[\da-f-]{36}$/);
  return { status: res.statusCode, headers: responseHeaders, result };
}

test('planner place search needs no AI session and only sends the query to HeiGIT', async () => {
  const handler = createPlaceSearchHandler({
    getApiKey: () => 'synthetic-ors-key',
    fetcher: async (url, options) => {
      assert.equal(url.origin + url.pathname, 'https://api.heigit.org/pelias/v1/search');
      assert.deepEqual(
        [...url.searchParams],
        [
          ['text', 'Central Park, New York'],
          ['size', '10'],
        ],
      );
      assert.deepEqual(options.headers, { Authorization: 'synthetic-ors-key' });
      assert.equal(options.redirect, 'error');
      return Response.json({
        features: [
          { properties: { label: 'Malformed' } },
          {
            properties: { label: ' Central Park, New York ', privateField: 'ignored' },
            geometry: { type: 'Point', coordinates: [-73.96, 40.78] },
          },
        ],
      });
    },
  });
  const response = await request(handler, { query: 'Central Park, New York' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(response.result, {
    matches: [{ label: 'Central Park, New York', coordinate: [-73.96, 40.78] }],
    addressFallback: false,
  });
});

test('searches the address layer first for numbered queries', async () => {
  let calls = 0;
  const handler = createPlaceSearchHandler({
    getApiKey: () => 'synthetic-ors-key',
    fetcher: async (url) => {
      calls++;
      assert.deepEqual(Object.fromEntries(url.searchParams), {
        text: '12 Main Street, Springfield',
        layers: 'address',
        size: '10',
      });
      return Response.json({
        features: [
          {
            properties: { label: 'Springfield' },
            geometry: { type: 'Point', coordinates: [-89.64, 39.78] },
          },
          {
            properties: { label: '12 Main Street, Springfield', layer: 'address' },
            geometry: { type: 'Point', coordinates: [-89.66, 39.8] },
          },
        ],
      });
    },
  });

  const response = await request(handler, { query: '12 Main Street, Springfield' });

  assert.equal(response.status, 200);
  assert.equal(calls, 1);
  assert.deepEqual(response.result.matches, [
    { label: '12 Main Street, Springfield', coordinate: [-89.66, 39.8] },
  ]);
  assert.equal(response.result.addressFallback, false);
});

test('falls back to general place results when the address layer has no match', async () => {
  let calls = 0;
  const handler = createPlaceSearchHandler({
    getApiKey: () => 'synthetic-ors-key',
    fetcher: async (url) => {
      calls++;
      if (calls === 1) {
        assert.deepEqual(Object.fromEntries(url.searchParams), {
          text: '12 Main Street, Springfield',
          layers: 'address',
          size: '10',
        });
        return Response.json({ features: [] });
      }
      assert.deepEqual(Object.fromEntries(url.searchParams), {
        text: '12 Main Street, Springfield',
        size: '10',
      });
      return Response.json({
        features: [
          {
            properties: { label: 'Springfield' },
            geometry: { type: 'Point', coordinates: [-89.64, 39.78] },
          },
        ],
      });
    },
  });

  const response = await request(handler, { query: '12 Main Street, Springfield' });

  assert.equal(response.status, 200);
  assert.equal(calls, 2);
  assert.deepEqual(response.result.matches, [
    { label: 'Springfield', coordinate: [-89.64, 39.78] },
  ]);
  assert.equal(response.result.addressFallback, true);
});

test('keeps provider ranking for queries without digits', async () => {
  const handler = createPlaceSearchHandler({
    getApiKey: () => 'synthetic-ors-key',
    fetcher: async () =>
      Response.json({
        features: [
          {
            properties: { label: 'Main Street, Springfield', layer: 'street' },
            geometry: { type: 'Point', coordinates: [-89.65, 39.79] },
          },
          {
            properties: { label: '12 Main Street, Springfield', layer: 'address' },
            geometry: { type: 'Point', coordinates: [-89.66, 39.8] },
          },
        ],
      }),
  });

  const response = await request(handler, { query: 'Main Street, Springfield' });

  assert.equal(response.status, 200);
  assert.deepEqual(response.result.matches, [
    { label: 'Main Street, Springfield', coordinate: [-89.65, 39.79] },
    { label: '12 Main Street, Springfield', coordinate: [-89.66, 39.8] },
  ]);
  assert.equal(response.result.addressFallback, false);
});

test('rejects foreign origins and extra route data before reaching the provider', async () => {
  const logs = [];
  const handler = createPlaceSearchHandler({
    getApiKey: () => '',
    fetcher: () => assert.fail('Unexpected provider request'),
    logger: (event) => logs.push(event),
  });
  const query = 'Private query';
  assert.equal(
    (await request(handler, { query }, { origin: 'https://elsewhere.test' })).status,
    403,
  );
  assert.equal((await request(handler, { query, waypoints: [] })).status, 400);
  const unavailable = await request(handler, { query });
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.result.error.code, 'places-not-configured');
  assert.equal(logs.at(-1).requestId, unavailable.headers.get('X-Request-Id'));
  assert.doesNotMatch(JSON.stringify(logs), /Private query/);
});
