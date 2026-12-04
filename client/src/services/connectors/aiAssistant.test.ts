import { afterEach, expect, it, vi } from 'vitest';
import { requestAi } from './aiAssistant';

const connection = {
  provider: 'deepseek',
  model: 'deepseek-flash',
  key: 'synthetic-key',
} as const;
const operation = {
  action: 'chat',
  language: 'en',
  summary: null,
  pointCount: 0,
  messages: [{ role: 'user', content: 'Find North Park.' }],
} as const;

afterEach(() => vi.unstubAllGlobals());

it('reports a validated progress event before the final answer arrives', async () => {
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array>();
  const writer = writable.getWriter();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(readable, {
        headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
      }),
    ),
  );
  const progress = vi.fn();
  const onText = vi.fn();
  const received = requestAi(
    connection,
    { ...operation, messages: [...operation.messages] },
    new AbortController().signal,
    { onProgress: progress, onText },
  );
  await writer.write(encoder.encode('{"progress":"prepare_'));
  expect(progress).not.toHaveBeenCalled();
  await writer.write(encoder.encode('place_search"}\n'));
  expect(progress).toHaveBeenCalledExactlyOnceWith('prepare_place_search');
  await writer.write(encoder.encode('{"delta":"Choose "}\n'));
  expect(onText).toHaveBeenCalledExactlyOnceWith('Choose ');
  await writer.write(encoder.encode('{"answer":{"text":"Choose a match.","target":null}}\n'));
  await writer.close();
  await expect(received).resolves.toEqual({ text: 'Choose a match.', target: null });
});

it('surfaces an error reported after progress instead of treating it as an answer', async () => {
  const frames = '{"progress":"prepare_place_search"}\n{"error":{"code":"timeout"}}\n';
  const response = new Response(frames, {
    headers: { 'Content-Type': 'application/x-ndjson' },
  });

  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  const onTextReset = vi.fn();
  await expect(
    requestAi(
      connection,
      { ...operation, messages: [...operation.messages] },
      new AbortController().signal,
      { onProgress: vi.fn(), onText: vi.fn(), onTextReset },
    ),
  ).rejects.toThrow('timeout');
});

it('resets streamed text when the server starts a tool phase', async () => {
  const response = new Response(
    '{"delta":"Maybe this…"}\n{"reset":true}\n{"delta":"Final answer."}\n{"answer":{"text":"Final answer.","target":null}}\n',
    { headers: { 'Content-Type': 'application/x-ndjson' } },
  );
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  const onText = vi.fn();
  const onTextReset = vi.fn();
  await expect(
    requestAi(
      connection,
      { ...operation, messages: [...operation.messages] },
      new AbortController().signal,
      { onText, onTextReset },
    ),
  ).resolves.toEqual({ text: 'Final answer.', target: null });
  expect(onText.mock.calls).toEqual([['Maybe this…'], ['Final answer.']]);
  expect(onTextReset).toHaveBeenCalledOnce();
});

it('accepts streamed answers longer than 1000 characters within the transport limit', async () => {
  const text = 'Подробный ответ. '.repeat(100);
  expect(text.length).toBeGreaterThan(1000);
  const frames = [{ delta: text }, { answer: { text, target: null } }].map((frame) =>
    JSON.stringify(frame),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(`${frames.join('\n')}\n`, {
        headers: { 'Content-Type': 'application/x-ndjson' },
      }),
    ),
  );
  const onText = vi.fn();
  await expect(
    requestAi(
      connection,
      { ...operation, messages: [...operation.messages] },
      new AbortController().signal,
      { onText },
    ),
  ).resolves.toEqual({ text, target: null });
  expect(onText).toHaveBeenCalledExactlyOnceWith(text);
});

it('does not keep a placement question for a place the user did not name', async () => {
  const response = Response.json({
    answer: { text: 'Where should it go?', target: null, pendingPlace: { name: 'South Park' } },
  });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  await expect(
    requestAi(
      connection,
      { ...operation, pointCount: 2, messages: [{ role: 'user', content: 'Add North Park.' }] },
      new AbortController().signal,
    ),
  ).resolves.toEqual({ text: 'Where should it go?', target: null });
});
