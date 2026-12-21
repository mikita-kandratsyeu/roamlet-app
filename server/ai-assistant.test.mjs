import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { createAiAssistantHandler } from './ai-assistant.mjs';

const base = { provider: 'openai', model: 'gpt-6-luna' };
const check = { ...base, action: 'check' };
const review = {
  ...base,
  action: 'review',
  language: 'ru',
  summary: { activity: 'hiking', distanceMetres: 2000, movingSeconds: 1800, pauseSeconds: 120 },
};
const key = 'synthetic-test-key';

function providerReply(message, finishReason = 'stop') {
  return Response.json({ choices: [{ message, finish_reason: finishReason }] });
}

async function request(handler, body, overrides = {}) {
  const req = {
    method: 'POST',
    headers: {
      host: 'roamlet.test',
      origin: 'https://roamlet.test',
      'x-forwarded-proto': 'https',
      'x-roamlet-request': '1',
      'content-type': 'application/json',
      authorization: `Bearer ${key}`,
      ...overrides,
    },
    body,
  };
  const res = new EventEmitter();
  const headers = {};
  const events = [];
  let json;
  res.setHeader = (name, value) => {
    headers[name] = value;
  };
  res.write = (value) => events.push(JSON.parse(value));
  res.end = (value) => {
    json = JSON.parse(value);
  };
  await handler(req, res);
  assert.match(headers['X-Request-Id'], /^[\da-f-]{36}$/);
  return { status: res.statusCode, headers, body: json, events };
}

test('social media suggestions send only allowlisted route facts and validate the design', async () => {
  const facts = {
    activity: 'hiking',
    format: 'story',
    tone: 'inspiring',
    distanceMetres: 2400,
  };
  const suggestion = {
    title: 'A short walk ahead',
    caption: 'A 2.4 km walk on the plan.',
    template: 'minimal',
    accent: 'teal',
    metrics: ['distanceMetres'],
  };
  let systemPrompt = '';
  let output = suggestion;
  let calls = 0;
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async (_url, { body }) => {
      const payload = JSON.parse(body);
      assert.deepEqual(JSON.parse(payload.messages[1].content), facts);
      assert.match(payload.messages[0].content, /Russian/);
      systemPrompt = payload.messages[0].content;
      assert.equal(payload.tools, undefined);
      calls++;
      return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] });
    },
  });
  const operation = { ...base, action: 'social', language: 'ru', facts };
  const invalid = await request(handler, { ...operation, facts: { ...facts, title: 'Private' } });
  assert.equal(invalid.status, 400);
  assert.equal(calls, 0);
  const result = await request(handler, operation);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { suggestion });
  assert.doesNotMatch(systemPrompt, /[А-Яа-яЁё]/);
  for (output of [
    { ...suggestion, template: 'elevation' },
    { ...suggestion, metrics: ['ascentMetres'] },
    { ...suggestion, title: 'x'.repeat(81) },
  ]) {
    const rejected = await request(handler, operation);
    assert.equal(rejected.status, 502);
    assert.equal(rejected.body.error.code, 'invalid-social');
  }
});

test('all AI providers can run bounded local chat tools before replying', async (t) => {
  const providers = [
    ['openai', 'gpt-6-luna', 'https://api.openai.com/v1/chat/completions'],
    ['openai', 'gpt-6.2-sol', 'https://api.openai.com/v1/chat/completions'],
    ['openai', 'gpt-6.3-astra', 'https://api.openai.com/v1/chat/completions'],
    ['openrouter', 'openai/gpt-6-luna', 'https://openrouter.ai/api/v1/chat/completions'],
    ['openrouter', 'openai/gpt-6.2-sol', 'https://openrouter.ai/api/v1/chat/completions'],
    ['openrouter', 'openai/gpt-6.3-astra', 'https://openrouter.ai/api/v1/chat/completions'],
    ['openrouter', 'anthropic/claude-sonnet-5.5', 'https://openrouter.ai/api/v1/chat/completions'],
    ['openrouter', 'google/gemini-3.1-flash-lite', 'https://openrouter.ai/api/v1/chat/completions'],
    ['openrouter', 'google/gemini-2.5-flash-lite', 'https://openrouter.ai/api/v1/chat/completions'],
    ['openrouter', 'google/gemini-4-neon', 'https://openrouter.ai/api/v1/chat/completions'],
    ['openrouter', 'deepseek/deepseek-v4.1-flash', 'https://openrouter.ai/api/v1/chat/completions'],
    ['openrouter', 'moonshotai/kimi-k3.1-pro', 'https://openrouter.ai/api/v1/chat/completions'],
    ['openrouter', 'xiaomi/mimo-v2.6-flash', 'https://openrouter.ai/api/v1/chat/completions'],
    ['openrouter', 'z-ai/glm-5.4', 'https://openrouter.ai/api/v1/chat/completions'],
    ['deepseek', 'deepseek-flash', 'https://api.deepseek.com/chat/completions'],
  ];
  for (const [provider, model, endpoint] of providers) {
    await t.test(`${provider}: ${model}`, async () => {
      const requests = [];
      const handler = createAiAssistantHandler({
        enabled: () => true,
        placeKey: () => assert.fail('Chat cannot initiate geocoding'),
        fetcher: async (url, { body }) => {
          assert.equal(url, endpoint);
          const payload = JSON.parse(body);
          assert.equal(payload.model, model);
          assert.ok(!payload.stream);
          requests.push(payload);
          if (provider === 'openrouter') {
            const lowReasoningModels = [
              'openai/gpt-6.2-sol',
              'openai/gpt-6.3-astra',
              'anthropic/claude-sonnet-5.5',
              'google/gemini-4-neon',
              'deepseek/deepseek-v4.1-flash',
              'moonshotai/kimi-k3.1-pro',
              'z-ai/glm-5.4',
            ];
            assert.deepEqual(payload.reasoning, {
              effort: lowReasoningModels.includes(model) ? 'low' : 'none',
            });
          }
          if (provider === 'openai') {
            assert.equal(
              payload.reasoning_effort,
              model === 'gpt-6.2-sol' || model === 'gpt-6.3-astra' ? 'low' : 'none',
            );
          }
          if (provider === 'deepseek') {
            assert.deepEqual(payload.thinking, { type: 'disabled' });
            assert.equal(payload.max_tokens, 900);
            assert.equal(payload.max_completion_tokens, undefined);
          }
          if (requests.length === 1)
            return providerReply(
              {
                content: '{"text":"Checking the facts…"}',
                tool_calls: [
                  {
                    id: 'budget',
                    type: 'function',
                    function: { name: 'compare_time_budget', arguments: '{"minutes":35}' },
                  },
                  {
                    id: 'places',
                    type: 'function',
                    function: {
                      name: 'prepare_place_search',
                      arguments: '{"places":[{"name":"North Park"}]}',
                    },
                  },
                ],
              },
              'tool_calls',
            );
          if (provider === 'openrouter' && requests.length === 2)
            return providerReply({ content: '{"text":"Unverified.","plan":["P1","P9"]}' });
          return providerReply({
            content: JSON.stringify({
              target: null,
              text: 'You may overrun.',
              ...(provider === 'openrouter' && { plan: ['P1', 'L1', 'P2'] }),
            }),
          });
        },
      });
      const result = await request(
        handler,
        {
          provider,
          model,
          action: 'chat',
          language: 'en',
          pointCount: 2,
          summary: {
            ...review.summary,
            details: {
              geometry: 'continuous',
              totalRange: { lowerSeconds: 1920, upperSeconds: 2400 },
            },
          },
          messages: [{ role: 'user', content: 'Can I fit in 35 minutes and stop at North Park?' }],
        },
        { accept: 'application/x-ndjson, application/json' },
      );
      assert.equal(result.status, 200);
      assert.equal(result.headers['Content-Type'], 'application/x-ndjson; charset=utf-8');
      assert.deepEqual(result.events, [
        { progress: 'compare_time_budget' },
        { progress: 'prepare_place_search' },
      ]);
      assert.deepEqual(result.body, {
        answer: {
          text: 'You may overrun.',
          target: null,
          ...(provider === 'openrouter' && {
            plan: ['P1', 'L1', 'P2'],
            placeQueries: [{ name: 'North Park' }],
          }),
        },
      });
      assert.equal(requests.length, provider === 'openrouter' ? 3 : 2);
      if (provider === 'openrouter') {
        assert.equal(requests[2].tools, undefined);
        assert.deepEqual(requests[2].messages.slice(0, -1), requests[1].messages);
        assert.match(requests[2].messages.at(-1).content, /invalid stop references/);
      }
      assert.deepEqual(
        requests[0].tools.map((tool) => tool.function.name),
        ['compare_time_budget', 'prepare_place_search'],
      );
      assert.equal(requests[1].tools, undefined);
      const toolMessages = requests[1].messages.filter(({ role }) => role === 'tool');
      assert.deepEqual(
        toolMessages.map(({ tool_call_id, content }) => [tool_call_id, JSON.parse(content)]),
        [
          ['budget', { result: 'may_overrun', budget: '35 min' }],
          ['places', { places: [{ name: 'North Park' }], searchRequiresConfirmation: true }],
        ],
      );
    });
  }
});

test('chat rejects unknown and repeated tool calls without running another request', async () => {
  for (const name of ['find_places', 'prepare_place_search']) {
    let calls = 0;
    const handler = createAiAssistantHandler({
      enabled: () => true,
      logger: () => {},
      placeKey: () => assert.fail('Chat cannot initiate geocoding'),
      fetcher: async () => {
        calls++;
        return Response.json({
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                tool_calls: [
                  {
                    id: 'call',
                    type: 'function',
                    function: { name, arguments: '{"places":[{"name":"North Park"}]}' },
                  },
                ],
              },
            },
          ],
        });
      },
    });
    const result = await request(handler, {
      ...base,
      action: 'chat',
      language: 'en',
      summary: null,
      pointCount: 0,
      messages: [{ role: 'user', content: 'Go to North Park.' }],
    });
    assert.equal(result.body.error.code, 'invalid-chat');
    assert.equal(calls, name === 'find_places' ? 1 : 2);
  }
});

test('AI check sends no route and reviews forward only the approved summary', async () => {
  const upstream = [];
  const handler = createAiAssistantHandler({
    enabled: () => true,
    fetcher: async (url, options) => {
      assert.equal(url, 'https://api.openai.com/v1/chat/completions');
      assert.equal(options.redirect, 'error');
      assert.equal(options.headers.Authorization, `Bearer ${key}`);
      upstream.push(JSON.parse(options.body));
      return Response.json({ choices: [{ message: { content: 'Synthetic recommendation' } }] });
    },
  });
  const verified = await request(handler, check);
  assert.deepEqual(verified.body, { connected: true });
  assert.equal(verified.headers['Cache-Control'], 'no-store');
  assert.deepEqual(upstream[0].messages, [{ role: 'user', content: 'Reply with OK.' }]);
  assert.equal(upstream[0].reasoning_effort, 'none');
  const assessed = await request(handler, review);
  assert.deepEqual(assessed.body, { text: 'Synthetic recommendation' });
  assert.equal(upstream[1].store, false);
  assert.equal(upstream[1].reasoning_effort, 'none');
  assert.match(upstream[1].messages[0].content, /Russian/);
  assert.doesNotMatch(upstream[1].messages[0].content, /[А-Яа-яЁё]/);
  assert.deepEqual(JSON.parse(upstream[1].messages[1].content.split('\n')[1]), review.summary);
  const custom = await request(handler, { ...check, model: 'gpt-4.1-mini' });
  assert.equal(custom.status, 400);
  assert.equal(custom.body.error.code, 'invalid-data');
  assert.equal(upstream.length, 2);
});

test('AI verifies curated alternatives only for their provider', async () => {
  const upstream = [];
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async (_url, options) => {
      const { model, reasoning_effort, reasoning, thinking } = JSON.parse(options.body);
      upstream.push([model, reasoning_effort ?? reasoning ?? thinking]);
      return Response.json({ choices: [{ message: { content: 'OK' } }] });
    },
  });
  for (const [provider, model] of [
    ['openai', 'gpt-6-sol'],
    ['openrouter', 'openai/gpt-6-sol'],
    ['deepseek', 'deepseek-v4-pro'],
  ]) {
    assert.equal((await request(handler, { ...check, provider, model })).status, 200);
  }
  const crossProvider = await request(handler, { ...check, model: 'deepseek-v4-pro' });
  assert.equal(crossProvider.status, 400);
  assert.equal(crossProvider.body.error.code, 'invalid-data');
  assert.deepEqual(upstream, [
    ['gpt-6-sol', 'none'],
    ['openai/gpt-6-sol', { effort: 'none' }],
    ['deepseek-v4-pro', { type: 'disabled' }],
  ]);
});

test('route chat forwards only bounded dialogue and maps only targets present in route facts', async () => {
  let content = JSON.stringify({ text: 'The last stage is longer.', target: 'longest-stage' });
  const upstream = [];
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async (_url, options) => {
      upstream.push(JSON.parse(options.body));
      return Response.json({ choices: [{ message: { content } }] });
    },
  });
  const messages = [
    { role: 'user', content: 'How long is this route?' },
    { role: 'assistant', content: 'It is 2 km.' },
    { role: 'user', content: 'What about the longest stage?' },
  ];
  const chat = { ...review, action: 'chat', messages };
  assert.deepEqual((await request(handler, chat)).body, {
    answer: { text: 'The last stage is longer.', target: null },
  });
  const summary = {
    ...chat.summary,
    movingSeconds: 218,
    pauseSeconds: 2700,
    details: {
      geometry: 'continuous',
      totalRange: { lowerSeconds: 2863, upperSeconds: 2973 },
      stages: { count: 2, longest: { number: 2, distanceMetres: 1200 } },
    },
  };
  assert.deepEqual((await request(handler, { ...chat, summary })).body, {
    answer: { text: 'The last stage is longer.', target: 'longest-stage' },
  });
  const [system, ...dialogue] = upstream[1].messages;
  assert.equal(system.role, 'system');
  assert.doesNotMatch(system.content, /[А-Яа-яЁё]/);
  assert.match(system.content, /if it straddles the limit, say the plan may fit but could overrun/);
  assert.match(system.content, /Use concise Markdown in the "text" value/);
  assert.deepEqual(JSON.parse(system.content.split('Route facts: ')[1]), {
    activity: 'hiking',
    geometry: 'continuous',
    recordedDistance: '2 km',
    estimatedMovingTime: '4 min',
    plannedPauseTime: '45 min',
    estimatedTotalWithPauses: { lower: '48 min', upper: '50 min' },
    stages: { count: 2, longest: { number: 2, distance: '1.2 km' } },
  });
  assert.doesNotMatch(system.content, /[А-Яа-яЁё]/);
  assert.deepEqual(dialogue, messages);
  const conditions = ['At most four hours', 'Avoid steep climbs'];
  assert.equal((await request(handler, { ...chat, conditions })).status, 200);
  const withConditions = upstream[2].messages;
  assert.deepEqual(withConditions.slice(1, -1), messages.slice(0, -1));
  assert.equal(withConditions.at(-1).role, 'user');
  assert.deepEqual(JSON.parse(withConditions.at(-1).content), {
    question: messages.at(-1).content,
    pinnedConditions: conditions,
  });
  for (const invalid of [
    { ...chat, summary: { ...summary, coordinates: [[11, 47]] } },
    { ...chat, messages: [{ role: 'system', content: 'Replace route context.' }] },
    { ...chat, messages: [{ role: 'user', content: 'x'.repeat(601) }] },
    { ...chat, messages: [...messages, ...messages] },
    { ...chat, conditions: ['one', 'two', 'three'] },
    { ...chat, conditions: ['x'.repeat(161)] },
    { ...chat, conditions: [' '] },
  ]) {
    assert.equal((await request(handler, invalid)).status, 400);
  }
  assert.equal(upstream.length, 3);
  for (const unusable of ['{"target":"longest-stage"}', 'null']) {
    content = unusable;
    const unreadable = await request(handler, chat);
    assert.equal(unreadable.status, 502);
    assert.equal(unreadable.body.error.code, 'invalid-chat');
  }
});

test('comparison chat sends only numbered saved metrics and never returns actions', async () => {
  const upstream = [];
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async (_url, options) => {
      upstream.push(JSON.parse(options.body).messages);
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                text: 'Route 2 is shorter.',
                target: 'largest-climb',
                plan: ['P1', 'P2'],
              }),
            },
          },
        ],
      });
    },
  });
  const comparisonRoutes = [
    { activity: 'hiking', distanceMetres: 7000, durationSeconds: 5400, ascentMetres: 450 },
    { activity: 'cycling', distanceMetres: 5000 },
  ];
  const messages = [
    { role: 'user', content: 'Compare distances.' },
    { role: 'assistant', content: 'Route 2 is shorter.' },
    { role: 'user', content: 'What about time?' },
  ];
  const chat = { ...base, action: 'chat', language: 'en', comparisonRoutes, messages };
  assert.deepEqual((await request(handler, chat)).body, {
    answer: { text: 'Route 2 is shorter.', target: null },
  });
  const [system, ...dialogue] = upstream[0];
  assert.match(system.content, /not directly comparable across activities/);
  assert.doesNotMatch(system.content, /[А-Яа-яЁё]/);
  assert.match(system.content, /which route fits each priority and why/);
  assert.match(system.content, /Use concise Markdown in the "text" value/);
  assert.deepEqual(JSON.parse(system.content.split('Comparison facts: ')[1]), [
    {
      routeNumber: 1,
      activity: 'hiking',
      distanceMetres: 7000,
      savedDuration: '1 h 30 min',
      ascentMetres: 450,
    },
    { routeNumber: 2, activity: 'cycling', distanceMetres: 5000 },
  ]);
  assert.deepEqual(dialogue, messages);
  for (const body of [
    { ...chat, pointCount: 2 },
    { ...chat, summary: review.summary },
    { ...chat, comparisonRoutes: comparisonRoutes.slice(0, 1) },
    { ...chat, comparisonRoutes: Array(6).fill(comparisonRoutes[0]) },
    ...[{ name: 'Private name' }, { coordinates: [[11, 47]] }, { durationSeconds: 0 }].map(
      (bad) => ({
        ...chat,
        comparisonRoutes: [{ ...comparisonRoutes[0], ...bad }, comparisonRoutes[1]],
      }),
    ),
  ]) {
    assert.equal((await request(handler, body)).status, 400);
  }
  assert.equal(upstream.length, 1);
});

test('garage chat sends only allowlisted bike facts and rejects mixed contexts', async () => {
  const upstream = [];
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async (_url, options) => {
      upstream.push(JSON.parse(options.body).messages);
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                text: 'Service the gravel bike chain soon.',
                target: 'map',
                plan: ['P1'],
              }),
            },
          },
        ],
      });
    },
  });
  const garageBikes = [
    {
      name: 'Gravel rig',
      type: 'gravel',
      speedKmh: 22,
      maintenanceCount: 1,
      recentMaintenance: [{ date: '2026-01-15', kind: 'chain', note: 'Waxed.' }],
    },
  ];
  const messages = [{ role: 'user', content: 'What should I service next?' }];
  const chat = { ...base, action: 'chat', language: 'en', garageBikes, messages };
  assert.deepEqual((await request(handler, chat)).body, {
    answer: { text: 'Service the gravel bike chain soon.', target: null },
  });
  const [system, ...dialogue] = upstream[0];
  assert.match(system.content, /bicycle garage assistant/);
  assert.match(system.content, /enough detail to act on it/);
  assert.doesNotMatch(system.content, /[А-Яа-яЁё]/);
  assert.match(system.content, /Use concise Markdown in the "text" value/);
  assert.doesNotMatch(system.content, /one or two sentences/);
  assert.deepEqual(JSON.parse(system.content.split('Garage facts: ')[1]), garageBikes);
  assert.deepEqual(dialogue, messages);
  for (const body of [
    { ...chat, pointCount: 2 },
    { ...chat, summary: review.summary },
    { ...chat, comparisonRoutes: [{ activity: 'cycling', distanceMetres: 5000 }] },
    { ...chat, garageBikes: [] },
    { ...chat, garageBikes: [{ ...garageBikes[0], type: 'unicycle' }] },
    { ...chat, garageBikes: [{ ...garageBikes[0], name: '' }] },
    { ...chat, garageBikes: [{ ...garageBikes[0], note: '   ' }] },
  ]) {
    assert.equal((await request(handler, body)).status, 400);
  }
  assert.equal(upstream.length, 1);
});

test('route chat only proposes known stops and accepts plain-text model replies without actions', async () => {
  let content = JSON.stringify({
    text: 'Start at the existing stop.',
    target: null,
    plan: ['P1', 'C1'],
  });
  let prompt = '';
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async (_url, options) => {
      prompt = JSON.parse(options.body).messages[0].content;
      return Response.json({ choices: [{ message: { content } }] });
    },
  });
  const chat = {
    ...base,
    action: 'chat',
    language: 'en',
    summary: null,
    pointCount: 1,
    messages: [
      { role: 'user', content: 'Could you help plan a ride?' },
      { role: 'assistant', content: 'Use 48.0000, 11.0000.' },
      { role: 'user', content: 'Yes, use my starting point.' },
      { role: 'assistant', content: 'Where do you want to finish?' },
      { role: 'user', content: 'Finish at 52.5200, 13.4050.' },
    ],
  };
  assert.deepEqual((await request(handler, chat)).body.answer.plan, ['P1', 'C1']);
  assert.match(prompt, /\["C1",52\.52,13\.405\]/);
  assert.doesNotMatch(prompt, /48\.0|\["C2"/);
  content = JSON.stringify({ text: 'A proposal.', target: null, plan: ['P1', 'C2'] });
  assert.deepEqual((await request(handler, chat)).body, {
    answer: { text: 'A proposal.', target: null, planUnavailable: true },
  });
  content = 'I can help choose an order for your stops.';
  assert.deepEqual((await request(handler, chat)).body, {
    answer: { text: content, target: null },
  });
  content = JSON.stringify({ text: 'Reverse the first two stops.', plan: ['P2', 'P1', 'P3'] });
  assert.deepEqual((await request(handler, { ...chat, pointCount: 3 })).body.answer, {
    text: 'Reverse the first two stops.',
    target: null,
    plan: ['P2', 'P1', 'P3'],
  });
  content = JSON.stringify({ text: 'Keep the current order.', plan: ['P1', 'P2', 'P3'] });
  assert.deepEqual((await request(handler, { ...chat, pointCount: 3 })).body.answer, {
    text: 'Keep the current order.',
    target: null,
  });
});

test('browser chat accepts a long OpenRouter reply without depending on provider SSE', async () => {
  const answer = [
    'Первый абзац. '.repeat(40).trim(),
    'Второй абзац. '.repeat(40).trim(),
    'Третий абзац. '.repeat(40).trim(),
  ].join('\n\n');
  assert.ok(answer.length > 1000);
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async (_url, { body }) => {
      const content = JSON.stringify({ text: answer, target: null });
      if (JSON.parse(body).stream)
        return new Response(
          `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: {"choices":[],"usage":{"completion_tokens":400}}\n\ndata: [DONE]\n\n`,
          { headers: { 'content-type': 'text/event-stream' } },
        );
      return providerReply({ content });
    },
  });
  const result = await request(
    handler,
    {
      provider: 'openrouter',
      model: 'openai/gpt-6-luna',
      action: 'chat',
      language: 'ru',
      summary: review.summary,
      pointCount: 2,
      messages: [
        { role: 'user', content: 'Разбери маршрут в трёх абзацах: темп, паузы и запас времени.' },
      ],
    },
    { accept: 'application/x-ndjson' },
  );
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { answer: { text: answer, target: null } });
  assert.deepEqual(result.events, []);
});

test('chat repairs malformed model replies once without exposing the draft', async () => {
  for (const corrected of ['{"text":"Corrected answer.","target":null}', '{"text":']) {
    const calls = [];
    const handler = createAiAssistantHandler({
      enabled: () => true,
      logger: () => {},
      fetcher: async (_url, { body, signal }) => {
        calls.push({ payload: JSON.parse(body), signal });
        return providerReply({ content: calls.length === 1 ? '{"text":"Unverified"' : corrected });
      },
    });
    const result = await request(
      handler,
      {
        ...base,
        action: 'chat',
        language: 'en',
        summary: null,
        pointCount: 0,
        messages: [{ role: 'user', content: 'How should I plan?' }],
      },
      { accept: 'application/x-ndjson' },
    );
    assert.equal(calls.length, 2);
    assert.equal(calls[1].signal, calls[0].signal);
    assert.equal(calls[1].payload.tools, undefined);
    assert.match(calls[1].payload.messages.at(-1).content, /expected format/);
    assert.deepEqual(result.events, []);
    if (corrected.endsWith('}'))
      assert.deepEqual(result.body.answer, { text: 'Corrected answer.', target: null });
    else {
      assert.equal(result.status, 502);
      assert.equal(result.body.error.code, 'invalid-chat');
      assert.equal(result.body.answer, undefined);
    }
  }
});

test('route chat accepts long prior replies within its bounded request body', async () => {
  const previousAnswer = 'a'.repeat(20_000);
  let forwarded;
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async (_url, { body }) => {
      forwarded = JSON.parse(body).messages;
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ text: 'Understood.', target: null }) } }],
      });
    },
  });
  const result = await request(handler, {
    ...base,
    action: 'chat',
    language: 'en',
    summary: null,
    pointCount: 0,
    messages: [
      { role: 'user', content: 'Earlier question.' },
      { role: 'assistant', content: previousAnswer },
      { role: 'user', content: 'Continue.' },
    ],
  });
  assert.equal(result.status, 200);
  assert.equal(forwarded[2].content, previousAnswer);
});

test('chat does not attempt a correction on quota, refusal, or an explicit planning limitation', async () => {
  const cases = [
    [() => new Response(null, { status: 429 }), 429, 'quota'],
    [
      () => providerReply({ content: null, refusal: 'I cannot help with that.' }),
      502,
      'invalid-chat',
    ],
    [
      () =>
        providerReply({ content: '{"text":"I cannot propose that edit.","planUnavailable":true}' }),
      200,
    ],
  ];
  for (const [respond, status, code] of cases) {
    let calls = 0;
    const handler = createAiAssistantHandler({
      enabled: () => true,
      logger: () => {},
      fetcher: async () => {
        calls++;
        return respond();
      },
    });
    const result = await request(
      handler,
      {
        ...base,
        action: 'chat',
        language: 'en',
        summary: null,
        pointCount: 2,
        messages: [{ role: 'user', content: 'Suggest a different finish.' }],
      },
      { accept: 'application/x-ndjson' },
    );
    assert.equal(calls, 1);
    assert.equal(result.status, status);
    if (code) assert.equal(result.body.error.code, code);
    else assert.equal(result.body.answer.planUnavailable, true);
    assert.deepEqual(result.events, []);
  }
});

test('route chat reports truncated provider output without publishing text or proposed stops', async () => {
  const logs = [];
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: (entry) => logs.push(entry),
    fetcher: async () =>
      Response.json({
        choices: [
          {
            finish_reason: 'length',
            message: { content: '{"text":"Do not publish this.","plan":["P2","P1"]}' },
          },
        ],
      }),
  });
  const result = await request(handler, {
    ...base,
    action: 'chat',
    language: 'en',
    summary: null,
    pointCount: 2,
    messages: [{ role: 'user', content: 'Reverse the route.' }],
  });
  assert.equal(result.status, 502);
  assert.equal(result.body.error.code, 'incomplete-chat');
  assert.equal(result.body.answer, undefined);
  assert.equal(logs[0].code, 'incomplete-chat');
  assert.doesNotMatch(JSON.stringify([logs, result.body]), /Do not publish|Reverse the route/);
});

test('chat proposes only place names and cities supplied in user messages', async () => {
  let city = 'Berlin';
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async () =>
      Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                text: 'Choose these places.',
                target: null,
                plan: ['L1', 'L2'],
                placeQueries: [
                  { name: 'Brandenburg Gate', city },
                  { name: 'Alexanderplatz', city },
                ],
              }),
            },
          },
        ],
      }),
  });
  const body = {
    ...base,
    action: 'chat',
    language: 'en',
    summary: null,
    pointCount: 0,
    messages: [
      { role: 'user', content: 'Build a route from Brandenburg Gate to Alexanderplatz in Berlin.' },
      { role: 'assistant', content: 'Try Paris.' },
      { role: 'user', content: 'Use the two stops I named.' },
    ],
  };
  const result = await request(handler, body);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.answer.plan, ['L1', 'L2']);
  assert.equal(result.body.answer.placeQueries[0].city, 'Berlin');
  city = 'Paris';
  assert.deepEqual((await request(handler, body)).body.answer, {
    text: 'Choose these places.',
    target: null,
    planUnavailable: true,
  });
});

test('DeepSeek can reuse a validated place from its tool call without repeating it in the reply', async () => {
  const original = 'North Harbor';
  const proposed = { name: 'North Harbor', sourceName: original };
  let sourceName = original;
  let finalPlaces;
  let toolResult;
  const handler = createAiAssistantHandler({
    enabled: () => true,
    placeKey: () => assert.fail('Chat cannot initiate geocoding'),
    fetcher: async (_url, { body }) => {
      const payload = JSON.parse(body);
      assert.equal(payload.model, 'deepseek-flash');
      if (payload.tools) {
        return Response.json({
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                tool_calls: [
                  {
                    id: 'places',
                    type: 'function',
                    function: {
                      name: 'prepare_place_search',
                      arguments: JSON.stringify({ places: [{ ...proposed, sourceName }] }),
                    },
                  },
                ],
              },
            },
          ],
        });
      }
      toolResult = JSON.parse(payload.messages.find(({ role }) => role === 'tool').content);
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                text: 'Review the stop before adding it.',
                target: null,
                edit: { op: 'append', stop: 'L1' },
                ...(finalPlaces && { placeQueries: finalPlaces }),
              }),
            },
          },
        ],
      });
    },
  });
  const input = {
    provider: 'deepseek',
    model: 'deepseek-flash',
    action: 'chat',
    language: 'ru',
    summary: null,
    pointCount: 2,
    messages: [{ role: 'user', content: `Добавь последнюю остановку к ${original}.` }],
  };
  const accepted = await request(handler, input);
  assert.deepEqual(toolResult, { places: [{ name: original }], searchRequiresConfirmation: true });
  assert.deepEqual(accepted.body.answer.plan, ['P1', 'P2', 'L1']);
  assert.deepEqual(accepted.body.answer.placeQueries, [{ name: original }]);

  finalPlaces = [{ name: 'Неуказанный аэропорт' }];
  const replaced = await request(handler, input);
  assert.equal(replaced.body.answer.plan, undefined);
  assert.equal(replaced.body.answer.placeQueries, undefined);

  finalPlaces = undefined;
  sourceName = 'неуказанному аэропорту';
  const rejected = await request(handler, input);
  assert.match(toolResult.error, /exact place-name spans/);
  assert.equal(rejected.body.answer.plan, undefined);
  assert.equal(rejected.body.answer.placeQueries, undefined);
});

test('route edits preserve unaffected stops and clarify an unspecified placement', async () => {
  let output;
  const handler = createAiAssistantHandler({
    enabled: () => true,
    fetcher: async () =>
      Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                text: 'Review the route change.',
                target: null,
                ...output,
              }),
            },
          },
        ],
      }),
  });
  const chat = {
    ...base,
    action: 'chat',
    language: 'en',
    summary: null,
    pointCount: 3,
    messages: [{ role: 'user', content: 'Use North Park or 52.52, 13.405.' }],
  };
  const placeQueries = [{ name: 'North Park' }];
  for (const [modelOutput, expected] of [
    [{ edit: { op: 'insert', stop: 'C1', after: 1 } }, { plan: ['P1', 'C1', 'P2', 'P3'] }],
    [{ edit: { op: 'swap', first: 2, second: 3 } }, { plan: ['P1', 'P3', 'P2'] }],
    [{ edit: { op: 'remove', position: 2 } }, { plan: ['P1', 'P3'] }],
    [
      { edit: { op: 'ask-placement', stop: 'L1' }, placeQueries },
      { pendingPlace: placeQueries[0] },
    ],
    [{ edit: { op: 'insert', stop: 'L1', after: 4 }, placeQueries }, { planUnavailable: true }],
    [{ edit: { op: 'append', stop: 'P1' } }, { planUnavailable: true }],
    [{ edit: { op: 'remove', position: 2 }, plan: ['P1', 'P3'] }, { planUnavailable: true }],
    [{ planUnavailable: true }, { planUnavailable: true }],
    [{ planUnavailable: 'true' }, {}],
  ]) {
    output = modelOutput;
    const result = await request(handler, chat);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.answer, {
      text: 'Review the route change.',
      target: null,
      ...expected,
    });
  }
});

test('explicit coordinate insertion and stop removal are planned locally', async () => {
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: () => assert.fail('Explicit route edits must not depend on provider output.'),
  });
  const cases = [
    {
      pointCount: 3,
      language: 'ru',
      content: 'Вставь точку 52.5200, 13.4050 после второй остановки. Остальные не меняй.',
      plan: ['P1', 'P2', 'C1', 'P3'],
    },
    {
      pointCount: 4,
      language: 'ru',
      content: 'Удали только вторую точку, сохрани порядок остальных.',
      plan: ['P1', 'P3', 'P4'],
    },
    {
      pointCount: 3,
      language: 'en',
      content: 'Insert point 52.5200, 13.4050 after the second stop.',
      plan: ['P1', 'P2', 'C1', 'P3'],
    },
    {
      pointCount: 4,
      language: 'en',
      content: 'Remove only the second stop and keep the others in order.',
      plan: ['P1', 'P3', 'P4'],
    },
  ];
  for (const { pointCount, language, content, plan } of cases) {
    const result = await request(handler, {
      ...base,
      action: 'chat',
      language,
      summary: null,
      pointCount,
      messages: [{ role: 'user', content }],
    });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.answer.plan, plan);
    assert.equal(result.body.answer.placeQueries, undefined);
  }
});

test('ambiguous compound route edits still use the model', async () => {
  let calls = 0;
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async () => {
      calls++;
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({ text: 'Which edit should I make?', target: null }),
            },
          },
        ],
      });
    },
  });
  const result = await request(handler, {
    ...base,
    action: 'chat',
    language: 'en',
    summary: null,
    pointCount: 4,
    messages: [
      {
        role: 'user',
        content: 'Insert 52.5200, 13.4050 after the second stop and remove the fourth stop.',
      },
    ],
  });
  assert.equal(calls, 1);
  assert.deepEqual(result.body.answer, { text: 'Which edit should I make?', target: null });
});

test('an explicit placement question retains the quoted stop when the model only replies in text', async () => {
  let content = 'Where should I place the stop?';
  const handler = createAiAssistantHandler({
    enabled: () => true,
    placeKey: () => assert.fail('Asking for placement must not start geocoding.'),
    fetcher: async () => Response.json({ choices: [{ message: { content } }] }),
  });
  const chat = {
    ...base,
    action: 'chat',
    language: 'ru',
    summary: null,
    pointCount: 2,
    messages: [{ role: 'user', content: 'Add «North Harbor», but first ask where to place it.' }],
  };
  const result = await request(handler, chat);
  assert.deepEqual(result.body.answer, {
    text: 'Where should I place the stop?',
    target: null,
    pendingPlace: { name: 'North Harbor' },
  });
  const ambiguous = await request(handler, {
    ...chat,
    messages: [
      {
        role: 'user',
        content: 'Add «North Park» or «South Park», but first ask where to place it.',
      },
    ],
  });
  assert.equal(ambiguous.body.answer.pendingPlace, undefined);

  content = JSON.stringify({
    text: 'I suggest adding it at the end.',
    edit: { op: 'append', stop: 'L1' },
    placeQueries: [{ name: 'North Harbor' }],
  });
  const premature = await request(handler, chat);
  assert.equal(premature.body.answer.plan, undefined);
  assert.deepEqual(premature.body.answer.pendingPlace, { name: 'North Harbor' });
});

test('explicit endpoints on an empty draft remain a searchable proposal if the model omits the plan', async () => {
  const handler = createAiAssistantHandler({
    enabled: () => true,
    placeKey: () => assert.fail('An endpoint proposal must not start geocoding.'),
    fetcher: async () =>
      Response.json({ choices: [{ message: { content: 'Уточните точки маршрута.' } }] }),
  });
  const chat = {
    ...base,
    action: 'chat',
    language: 'ru',
    summary: null,
    pointCount: 0,
    messages: [
      {
        role: 'user',
        content: 'Построй маршрут от «Северный парк» до «Южный парк». Город: Минск.',
      },
    ],
  };
  const result = await request(handler, chat);
  assert.deepEqual(result.body.answer.plan, ['L1', 'L2']);
  assert.deepEqual(result.body.answer.placeQueries, [
    { name: 'Северный парк', city: 'Минск' },
    { name: 'Южный парк', city: 'Минск' },
  ]);
  const existing = await request(handler, { ...chat, pointCount: 2 });
  assert.equal(existing.body.answer.plan, undefined);
  const english = await request(handler, {
    ...chat,
    language: 'en',
    messages: [{ role: 'user', content: 'Build a route from "North Park" to "South Park".' }],
  });
  assert.deepEqual(english.body.answer.placeQueries, [
    { name: 'North Park' },
    { name: 'South Park' },
  ]);
});

test('an explicit named append preserves the current stops even when the model omits the plan', async () => {
  const handler = createAiAssistantHandler({
    enabled: () => true,
    placeKey: () => assert.fail('An append proposal must not start geocoding.'),
    fetcher: async () =>
      Response.json({ choices: [{ message: { content: 'Уточните остановку.' } }] }),
  });
  const chat = {
    ...base,
    action: 'chat',
    language: 'ru',
    summary: review.summary,
    messages: [
      {
        role: 'user',
        content: 'Добавь «Северный парк» последней остановкой. Первые две точки не меняй.',
      },
    ],
  };
  const appended = await request(handler, { ...chat, pointCount: 2 });
  assert.deepEqual(appended.body.answer.plan, ['P1', 'P2', 'L1']);
  assert.deepEqual(appended.body.answer.placeQueries, [{ name: 'Северный парк' }]);

  for (const input of [
    chat,
    { ...chat, pointCount: 50 },
    {
      ...chat,
      pointCount: 2,
      messages: [
        {
          role: 'user',
          content: 'Добавь «Северный парк» последней остановкой. Удали первую точку.',
        },
      ],
    },
  ]) {
    const unchanged = await request(handler, input);
    assert.equal(unchanged.status, 200);
    assert.equal(unchanged.body.answer.plan, undefined);
    assert.equal(unchanged.body.answer.placeQueries, undefined);
  }
});

test('explicit place lookup forwards names only and keeps the AI key separate', async () => {
  let calls = 0;
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    placeKey: () => 'synthetic-geocoding-key',
    fetcher: async (url, options) => {
      calls++;
      assert.equal(url.origin + url.pathname, 'https://api.heigit.org/pelias/v1/search');
      assert.deepEqual(Object.fromEntries(url.searchParams), {
        text: 'Brandenburg Gate, Berlin',
        size: '10',
      });
      assert.deepEqual(options.headers, { Authorization: 'synthetic-geocoding-key' });
      return Response.json({
        features: [
          {
            properties: { label: 'Brandenburg Gate, Berlin', privateMetadata: 'not forwarded' },
            geometry: { type: 'Point', coordinates: [13.3777, 52.5163] },
          },
          { properties: { label: 'Invalid' }, geometry: { type: 'Point', coordinates: [181, 52] } },
        ],
      });
    },
  });
  const body = { ...base, action: 'find-places', names: ['Brandenburg Gate, Berlin'] };
  assert.deepEqual((await request(handler, body)).body, {
    results: [[{ label: 'Brandenburg Gate, Berlin', coordinate: [13.3777, 52.5163] }]],
  });
  assert.equal((await request(handler, { ...body, viewport: [0, 0, 1, 1] })).status, 400);
  assert.equal((await request(handler, { ...body, names: ['https://example.test'] })).status, 400);
  assert.equal(calls, 1);
  const unavailable = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    placeKey: () => '',
    fetcher: () => assert.fail(),
  });
  assert.equal((await request(unavailable, body)).body.error.code, 'places-not-configured');
});

test('OpenRouter accepts namespaced model IDs and only uses its fixed endpoint', async () => {
  let response = Response.json({ choices: [{ message: { content: 'OK' } }] });
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async (url, options) => {
      assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
      assert.equal(options.redirect, 'error');
      assert.equal(options.headers.Authorization, 'Bearer synthetic-openrouter-key');
      const payload = JSON.parse(options.body);
      assert.equal(payload.model, 'openai/gpt-6-luna');
      assert.equal(payload.max_tokens, 128);
      assert.deepEqual(payload.reasoning, { effort: 'none' });
      assert.equal(payload.store, undefined);
      assert.deepEqual(payload.messages, [{ role: 'user', content: 'Reply with OK.' }]);
      return response;
    },
  });

  const input = { action: 'check', provider: 'openrouter', model: 'openai/gpt-6-luna' };
  const headers = { authorization: 'Bearer synthetic-openrouter-key' };
  assert.deepEqual((await request(handler, input, headers)).body, { connected: true });
  response = new Response('Provider details must not be forwarded', { status: 402 });
  const result = await request(handler, input, headers);
  assert.equal(result.status, 429);
  assert.equal(result.body.error.code, 'quota');
});

test('detailed reviews forward bounded anonymous facts and require all four answer sections', async () => {
  const summary = {
    ...review.summary,
    details: {
      geometry: 'continuous',
      totalRange: { lowerSeconds: 1800, upperSeconds: 2400 },
      waypointPauses: { count: 1, longestSeconds: 120 },
      stages: { count: 2, longest: { number: 2, distanceMetres: 1200 } },
      climbs: { count: 1, largest: { startMetres: 300, lengthMetres: 400, gainMetres: 35 } },
    },
  };
  const structured = {
    pace: 'Keep the first stage easy.',
    breaks: 'Use the planned pause.',
    buffer: 'Use the upper estimate as a reference.',
    limitations: 'No current trail data.',
  };
  let content = JSON.stringify(structured);
  let calls = 0;
  let language = 'ru';
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async (_url, options) => {
      calls++;
      const payload = JSON.parse(options.body);
      assert.deepEqual(JSON.parse(payload.messages[1].content.split('\n')[1]), summary);
      assert.match(
        payload.messages[0].content,
        new RegExp(`only in ${language === 'ru' ? 'Russian' : 'English'}; do not switch languages`),
      );
      assert.match(payload.messages[0].content, /already includes pauses/);
      assert.match(payload.messages[0].content, /pace, breaks, buffer, limitations/);
      assert.match(payload.messages[0].content, /one thing to verify before relying on the plan/);
      return Response.json({ choices: [{ message: { content } }] });
    },
  });
  assert.deepEqual((await request(handler, { ...review, summary })).body, { review: structured });
  language = 'en';
  assert.deepEqual((await request(handler, { ...review, language, summary })).body, {
    review: structured,
  });
  language = 'ru';
  content = `\`\`\`json\n${JSON.stringify(structured)}\n\`\`\``;
  assert.deepEqual((await request(handler, { ...review, language, summary })).body, {
    review: structured,
  });
  content = JSON.stringify({ pace: 'Incomplete advice' });
  const incomplete = await request(handler, { ...review, language, summary });
  assert.equal(incomplete.status, 502);
  assert.equal(incomplete.body.error.code, 'invalid-review');
  const { longest } = summary.details.stages;
  const withPrivatePoint = {
    ...summary,
    details: {
      ...summary.details,
      stages: {
        ...summary.details.stages,
        longest: { ...longest, name: 'Private waypoint' },
      },
    },
  };
  assert.equal((await request(handler, { ...review, summary: withPrivatePoint })).status, 400);
  assert.equal(
    (
      await request(handler, {
        ...review,
        summary: { ...summary, details: { ...summary.details, geometry: 'gaps' } },
      })
    ).status,
    400,
  );
  assert.equal(calls, 4);
});

test('AI proxy rejects cross-origin requests and extra route or endpoint data before contacting a provider', async () => {
  let upstream = 0;
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: () => {
      upstream++;
    },
  });
  assert.equal((await request(handler, check, { origin: 'https://other.test' })).status, 403);
  assert.equal((await request(handler, check, { origin: undefined })).status, 403);
  assert.equal((await request(handler, { ...check, provider: 'https://other.test' })).status, 400);
  assert.equal((await request(handler, { ...check, provider: 'openrouter' })).status, 400);
  assert.equal((await request(handler, { ...check, url: 'https://other.test' })).status, 400);
  assert.equal((await request(handler, { ...check, summary: review.summary })).status, 400);
  assert.equal(
    (await request(handler, { ...review, summary: { ...review.summary, geometry: [] } })).status,
    400,
  );
  assert.equal((await request(handler, 'x'.repeat(32_769))).status, 413);
  assert.equal(upstream, 0);
});

test('AI proxy reports known failure categories without exposing credentials or provider bodies', async () => {
  const logs = [];
  let response;
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: (entry) => logs.push(entry),
    fetcher: async () => response,
  });

  for (const [upstreamStatus, status, code] of [
    [401, 401, 'auth'],
    [404, 422, 'not-found'],
    [429, 429, 'quota'],
  ]) {
    response = new Response(key, { status: upstreamStatus });
    const result = await request(handler, review);
    assert.equal(result.status, status);
    assert.equal(result.body.error.code, code);
    assert.equal(logs.at(-1).requestId, result.headers['X-Request-Id']);
    assert.ok(!JSON.stringify(result).includes(key));
  }
  response = new Response('a'.repeat(32_769));
  assert.equal((await request(handler, review)).status, 502);
  assert.ok(!JSON.stringify(logs).includes(key));
  assert.deepEqual(
    logs.map((entry) => entry.code),
    ['auth', 'not-found', 'quota', 'unavailable'],
  );
  assert.deepEqual(
    logs.slice(0, 3).map(({ modelProvider, stage }) => [modelProvider, stage]),
    [
      ['openai', 'provider-response'],
      ['openai', 'provider-response'],
      ['openai', 'provider-response'],
    ],
  );
  assert.ok(
    logs.every((entry) => entry.event === 'api_failure' && entry.subsystem === 'connector'),
  );
});

test('a disabled deployment does not forward user keys to the provider', async () => {
  const handler = createAiAssistantHandler({
    enabled: () => false,
    logger: () => {},
    fetcher: () => assert.fail('Unexpected provider call'),
  });
  const result = await request(handler, check);
  assert.equal(result.status, 503);
  assert.equal(result.body.error.code, 'configuration');
});

test('remembered sessions keep the key encrypted, restore metadata without OpenAI, and expire', async () => {
  let now = 1_800_000_000_000;
  const upstream = [];
  const handler = createAiAssistantHandler({
    enabled: () => true,
    sessionKey: () => Buffer.alloc(32, 27),
    now: () => now,
    logger: () => {},
    fetcher: async (_url, options) => {
      upstream.push(options.headers.Authorization);
      return Response.json({ choices: [{ message: { content: 'OK' } }] });
    },
  });
  const checked = await request(handler, { ...check, remember: true });
  const expiresAt = now + 604_800_000;
  const { sessionId } = checked.body;
  assert.match(sessionId, /^[a-f0-9]{32}$/);
  assert.deepEqual(checked.body, { connected: true, expiresAt, sessionId });
  const [session, hint] = checked.headers['Set-Cookie'];
  assert.match(
    session,
    /^__Host-roamlet-ai-session=[\w-]+; Path=\/; Max-Age=604800; SameSite=Strict; Secure; HttpOnly$/,
  );
  assert.match(hint, /^roamlet-ai-remembered=1; Path=\/; Max-Age=604800; SameSite=Strict; Secure$/);
  assert.ok(!JSON.stringify(checked).includes(key));
  const cookie = session.split(';')[0];
  const headers = { cookie, authorization: undefined };
  now = expiresAt - 1;
  const restored = await request(handler, { action: 'session' }, headers);
  assert.deepEqual(restored.body, { connected: true, ...base, expiresAt, sessionId });
  assert.equal(restored.headers['Set-Cookie'], undefined);
  assert.equal(upstream.length, 1);
  const savedReview = { ...review, sessionId };
  const tampered = cookie.replace(/=./, (head) => (head === '=a' ? '=b' : '=a'));
  assert.equal(
    (await request(handler, savedReview, { ...headers, cookie: tampered })).body.error.code,
    'session-expired',
  );
  assert.equal(
    (
      await request(handler, savedReview, {
        ...headers,
        origin: 'https://elsewhere.test',
        host: 'elsewhere.test',
      })
    ).status,
    401,
  );
  assert.equal(
    (await request(handler, { ...savedReview, model: 'gpt-4.1-mini' }, headers)).status,
    400,
  );
  assert.equal(
    (await request(handler, { ...savedReview, sessionId: 'f'.repeat(32) }, headers)).status,
    401,
  );
  assert.deepEqual((await request(handler, savedReview, headers)).body, { text: 'OK' });
  assert.deepEqual(upstream, [`Bearer ${key}`, `Bearer ${key}`]);
  const disconnected = await request(handler, { action: 'disconnect' }, headers);
  assert.deepEqual(disconnected.body, { connected: false });
  assert.ok(disconnected.headers['Set-Cookie'].every((value) => value.includes('Max-Age=0')));
  now = expiresAt;
  assert.deepEqual((await request(handler, { action: 'session' }, headers)).body, {
    connected: false,
  });
  assert.equal((await request(handler, savedReview, headers)).status, 401);
  assert.equal(upstream.length, 2);
});

test('a remembered key can verify another model only for its own provider and original lease', async () => {
  let now = 1_800_000_000_000;
  let rejectModel = false;
  const models = [];
  const handler = createAiAssistantHandler({
    enabled: () => true,
    sessionKey: () => Buffer.alloc(32, 27),
    now: () => now,
    logger: () => {},
    fetcher: async (url, { body, headers }) => {
      assert.equal(url, 'https://api.openai.com/v1/chat/completions');
      assert.equal(headers.Authorization, `Bearer ${key}`);
      models.push(JSON.parse(body).model);
      return rejectModel ? new Response(null, { status: 429 }) : providerReply({ content: 'OK' });
    },
  });
  const original = await request(handler, { ...check, remember: true });
  const { sessionId, expiresAt } = original.body;
  const cookie = original.headers['Set-Cookie'][0].split(';')[0];
  const headers = { cookie, authorization: undefined };
  const changeModel = { ...check, model: 'gpt-6-sol', sessionId };
  now += 2000;
  assert.equal(
    (
      await request(
        handler,
        { ...changeModel, provider: 'deepseek', model: 'deepseek-flash' },
        headers,
      )
    ).body.error.code,
    'session-expired',
  );
  assert.equal(
    (await request(handler, { ...changeModel, sessionId: 'f'.repeat(32) }, headers)).status,
    401,
  );
  assert.equal((await request(handler, changeModel, { cookie })).status, 400);
  assert.deepEqual(models, ['gpt-6-luna']);
  rejectModel = true;
  const failed = await request(handler, changeModel, headers);
  assert.equal(failed.status, 429);
  assert.equal(failed.headers['Set-Cookie'], undefined);
  assert.deepEqual((await request(handler, { action: 'session' }, headers)).body, {
    connected: true,
    ...base,
    sessionId,
    expiresAt,
  });

  rejectModel = false;
  const updated = await request(handler, changeModel, headers);
  assert.equal(updated.status, 200);
  assert.equal(updated.body.expiresAt, expiresAt);
  assert.notEqual(updated.body.sessionId, sessionId);
  const [updatedCookie] = updated.headers['Set-Cookie'];
  assert.match(updatedCookie, /Max-Age=604798;.*HttpOnly/);
  const updatedHeaders = { ...headers, cookie: updatedCookie.split(';')[0] };
  assert.deepEqual((await request(handler, { action: 'session' }, updatedHeaders)).body, {
    connected: true,
    provider: 'openai',
    model: 'gpt-6-sol',
    sessionId: updated.body.sessionId,
    expiresAt,
  });
  assert.equal((await request(handler, { ...review, sessionId }, updatedHeaders)).status, 401);
  assert.deepEqual(models, ['gpt-6-luna', 'gpt-6-sol', 'gpt-6-sol']);
});

test('remembering with missing encryption configuration fails before contacting a provider', async () => {
  const handler = createAiAssistantHandler({
    enabled: () => true,
    sessionKey: () => null,
    logger: () => {},
    fetcher: () => assert.fail('Unexpected provider call'),
  });
  const result = await request(handler, { ...check, remember: true });
  assert.equal(result.status, 503);
  assert.equal(result.body.error.code, 'remember-unavailable');
});

test('AI settings report when remembering is unavailable without testing a provider key', async () => {
  let encryptionKey = null;
  const handler = createAiAssistantHandler({
    enabled: () => true,
    sessionKey: () => encryptionKey,
    logger: () => {},
    fetcher: () => assert.fail('Unexpected provider call'),
  });
  const checkAvailability = () =>
    request(handler, { action: 'capabilities' }, { authorization: undefined });
  assert.deepEqual((await checkAvailability()).body, { rememberAvailable: false });
  encryptionKey = Buffer.alloc(32, 42);
  assert.deepEqual((await checkAvailability()).body, { rememberAvailable: true });
});

test('AI comparison forwards only timing values and rejects identifying fields and reversed ranges', async () => {
  const current = {
    movingSeconds: 3600,
    pauseSeconds: 600,
    lowerSeconds: 3900,
    upperSeconds: 4800,
  };
  const alternative = { ...current, pauseSeconds: 900, lowerSeconds: 4200, upperSeconds: 5100 };
  const input = {
    ...base,
    action: 'compare',
    language: 'ru',
    comparison: { activity: 'hiking', current, alternative },
  };
  let requests = 0;
  const handler = createAiAssistantHandler({
    enabled: () => true,
    logger: () => {},
    fetcher: async (_url, options) => {
      requests++;
      const payload = JSON.parse(options.body);
      assert.match(payload.messages[0].content, /already include pauses/);
      assert.match(payload.messages[0].content, /Do not assume a deadline/);
      assert.deepEqual(JSON.parse(payload.messages[1].content.split('\n')[1]), {
        activity: 'hiking',
        current: { moving: '1 h', pauses: '10 min', totalRange: '1 h 5 min – 1 h 20 min' },
        alternative: { moving: '1 h', pauses: '15 min', totalRange: '1 h 10 min – 1 h 25 min' },
        shorterUpperBound: 'current',
        upperBoundDifference: '5 min',
        alternativeMovingTime: 'unchanged',
        alternativePauseTime: 'longer',
      });
      return Response.json({
        choices: [
          {
            message: {
              content: 'Разница — 300 секунд. Верхние оценки: 4 800 секунд и 5 100 секунд.',
            },
          },
        ],
      });
    },
  });
  assert.deepEqual((await request(handler, input)).body, {
    explanation: 'Разница — 5 мин. Верхние оценки: 1 ч 20 мин и 1 ч 25 мин.',
  });
  assert.equal(
    (
      await request(handler, {
        ...input,
        comparison: { ...input.comparison, routeName: 'Private route' },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(handler, {
        ...input,
        comparison: { ...input.comparison, alternative: { ...alternative, upperSeconds: 10 } },
      })
    ).status,
    400,
  );
  assert.equal(requests, 1);
});

test('AI deadline includes a stalled response body', async () => {
  let cancelled = false;
  const keepAlive = setInterval(() => {}, 1000);
  try {
    const handler = createAiAssistantHandler({
      enabled: () => true,
      timeout: 10,
      logger: () => {},
      fetcher: async () =>
        new Response(
          new ReadableStream({
            cancel() {
              cancelled = true;
            },
          }),
        ),
    });
    const result = await request(handler, review);
    assert.equal(result.status, 504);
    assert.equal(result.body.error.code, 'timeout');
    assert.equal(cancelled, true);
  } finally {
    clearInterval(keepAlive);
  }
});
