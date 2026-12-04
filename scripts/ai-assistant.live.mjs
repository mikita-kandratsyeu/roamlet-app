import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { createAiAssistantHandler } from '../server/ai-assistant.mjs';
import { AI_MODELS } from '../shared/ai-models.mjs';

test('live route chat with the selected provider', async (t) => {
  const { ROAMLET_AI_LIVE_PROVIDER: provider, ROAMLET_AI_LIVE_KEY: key } = process.env;
  assert.ok(
    Object.hasOwn(AI_MODELS, provider),
    'Set ROAMLET_AI_LIVE_PROVIDER to openai, openrouter or deepseek.',
  );
  assert.ok(
    key && /^[\x21-\x7e]{1,512}$/.test(key),
    'Set ROAMLET_AI_LIVE_KEY to the chosen provider key.',
  );
  const handler = createAiAssistantHandler({
    enabled: () => true,
    sessionKey: () => null,
    logger: () => {},
  });

  async function chat(content, pointCount) {
    const req = {
      method: 'POST',
      headers: {
        host: 'roamlet.test',
        origin: 'https://roamlet.test',
        'x-forwarded-proto': 'https',
        'x-roamlet-request': '1',
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
      },
      body: {
        action: 'chat',
        provider,
        model: AI_MODELS[provider][0],
        language: 'ru',
        ...(pointCount === undefined
          ? {
              summary: {
                activity: 'hiking',
                distanceMetres: 2000,
                movingSeconds: 1800,
                pauseSeconds: 120,
              },
            }
          : { summary: null, pointCount }),
        messages: [{ role: 'user', content }],
      },
    };
    const res = new EventEmitter();
    let result;
    res.setHeader = () => {};
    res.end = (value) => {
      result = JSON.parse(value);
    };
    await handler(req, res);
    assert.equal(res.statusCode, 200, `${provider}: ${result?.error?.code ?? 'no response'}`);
    assert.ok(result?.answer, `${provider}: expected a chat answer`);
    return result.answer;
  }

  await t.test('route proposal and action contract', async (t) => {
    await t.test('proposes the two places in order for a new route', async () => {
      const answer = await chat(
        'Проложи маршрут от «Бранденбургские ворота» до «Александерплац». Город: Берлин.',
        0,
      );
      const orderedPlaces = answer.plan?.map(
        (ref) => answer.placeQueries?.[Number(ref.slice(1)) - 1],
      );
      assert.deepEqual(
        orderedPlaces?.map(({ name, city } = {}) => [name?.toLowerCase(), city?.toLowerCase()]),
        [
          ['бранденбургские ворота', 'берлин'],
          ['александерплац', 'берлин'],
        ],
      );
    });

    await t.test('appends a named stop without moving the existing two', async () => {
      const answer = await chat(
        'Добавь «Аэропорт Гомель» последней остановкой. Первые две точки не меняй.',
        2,
      );
      assert.deepEqual(answer.plan, ['P1', 'P2', 'L1']);
      assert.equal(answer.placeQueries?.[0]?.name.toLowerCase(), 'аэропорт гомель');
    });

    await t.test('asks for placement without producing an actionable plan', async () => {
      const answer = await chat(
        'Добавь «Аэропорт Гомель», но сперва спроси, куда его поставить.',
        2,
      );
      assert.equal(answer.plan, undefined);
      assert.equal(answer.pendingPlace?.name.toLowerCase(), 'аэропорт гомель');
    });

    await t.test('swaps only the requested stops', async () => {
      const answer = await chat('Поменяй местами вторую и третью точки. Остальные не трогай.', 4);
      assert.deepEqual(answer.plan, ['P1', 'P3', 'P2', 'P4']);
      assert.equal(answer.placeQueries, undefined);
    });

    await t.test('does not prepare actionable stops for a read-only route', async () => {
      const answer = await chat('Добавь «Аэропорт Гомель» последней остановкой.');
      assert.equal(answer.plan, undefined);
      assert.equal(answer.placeQueries, undefined);
      assert.equal(answer.pendingPlace, undefined);
    });
  });

  await t.test('model reply quality', async (t) => {
    await t.test('quotes the known distance without digressing', async () => {
      const { text, plan, planUnavailable } = await chat('Какова длина маршрута?');
      assert.ok(
        /(?:^|[^\d.,])2(?:[.,]0+)?\s*(?:км(?!\p{L})|километр)/iu.test(text),
        'Expected the supplied distance of 2 km.',
      );
      assert.ok(text.trim().split(/\s+/u).length <= 25, 'Expected a short factual answer.');
      assert.equal(plan, undefined);
      assert.equal(planUnavailable, undefined);
    });

    await t.test('acknowledges missing route data without inventing a time', async () => {
      const { text, plan, planUnavailable } = await chat('Сколько времени займёт этот маршрут?', 0);
      assert.ok(
        /(?:маршрут|трек|точк|данн)/iu.test(text) && /(?:нет|не\s|без\s|сначала|нужн)/iu.test(text),
        'Expected an explanation of the missing data.',
      );
      assert.ok(
        !/(?:\d\s*(?:мин|час|ч(?!\p{L}))|\d{1,2}:\d{2})/iu.test(text),
        'Expected no numeric duration without a calculated route.',
      );
      assert.ok(
        text.trim().split(/\s+/u).length <= 40,
        'Expected a brief explanation and next step.',
      );
      assert.equal(plan, undefined);
      assert.equal(planUnavailable, undefined);
    });
  });
});
