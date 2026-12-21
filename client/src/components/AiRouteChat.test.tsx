import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { calculateStats } from '../domain/stats';
import type { Coordinate, PlannedRoute } from '../domain/types';
import i18n from '../i18n';
import { AiRouteChat } from './AiRouteChat';
import { Toaster } from './ui/sonner';

const segment: Coordinate[] = [
  [11, 47, 100],
  [11.01, 47, 150],
];
const route: PlannedRoute = {
  id: 'private-route',
  name: 'Private trail',
  description: 'Private notes',
  activity: 'hiking',
  source: 'gpx',
  segments: [segment],
  waypoints: [],
  stats: calculateStats([segment], 'hiking'),
  createdAt: '2026-12-01',
  updatedAt: '2026-12-01',
};
const props = {
  connection: { provider: 'openai' as const, model: 'gpt-4.1-mini', key: 'synthetic' },
  route,
  waypoints: route.waypoints,
  timing: null,
  stopsMinutes: 0,
  online: true,
  open: true,
  onClose: vi.fn(),
  onClearMap: vi.fn(),
  onShowOnMap: vi.fn(),
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('shows the selected model name in the heading area and keeps the provider on send', async () => {
  await i18n.changeLanguage('en');
  const { rerender } = render(
    <AiRouteChat
      {...props}
      connection={{
        provider: 'openrouter',
        model: 'google/gemini-3.1-flash-lite',
        key: 'synthetic',
      }}
    />,
  );
  const header = screen.getByRole('heading', { name: 'Route chat' }).closest('header');
  if (!header) throw new Error('Route chat header must be present');
  expect(within(header).getAllByText('Gemini 3.1 Flash-Lite')).not.toHaveLength(0);
  expect(screen.getByRole('button', { name: 'Send to OpenRouter' })).toBeInTheDocument();

  rerender(
    <AiRouteChat
      {...props}
      connection={{ provider: 'deepseek', model: 'deepseek-v4-pro', key: 'synthetic' }}
    />,
  );
  expect(within(header).getAllByText('DeepSeek V4 Pro')).not.toHaveLength(0);
  expect(within(header).queryByText('Gemini 3.1 Flash-Lite')).not.toBeInTheDocument();
});

it('opts the chat composer out of browser autofill', async () => {
  await i18n.changeLanguage('en');
  render(<AiRouteChat {...props} />);

  expect(screen.getByRole('textbox', { name: 'Your question' })).toHaveAttribute(
    'autocomplete',
    'off',
  );
  expect(screen.getByRole('textbox', { name: 'Your question' })).toHaveAttribute(
    'spellcheck',
    'true',
  );
});

it('shows the route review as the previous chat reply and pre-fills a follow-up', async () => {
  await i18n.changeLanguage('en');
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  const review = {
    question: 'Can you explain these recommendations in more detail?',
    review: 'Time buffer: Leave an extra hour.\nLimits: Check access.',
  };
  const onConsumed = vi.fn();
  render(
    <AiRouteChat
      {...props}
      initialRouteReview={review}
      onInitialRouteReviewConsumed={onConsumed}
    />,
  );

  expect(
    await screen.findByText('Quick route review', { selector: '.route-chat-question' }),
  ).toBeVisible();
  expect(screen.getByText(/Time buffer: Leave an extra hour\./)).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Your question' })).toHaveValue(
    'Can you explain these recommendations in more detail?',
  );
  expect(onConsumed).toHaveBeenCalledOnce();
  expect(fetcher).not.toHaveBeenCalled();
});

it('renders assistant Markdown safely with headings, lists, tables, and links', async () => {
  await i18n.changeLanguage('en');
  const text = [
    '## Service check',
    '',
    '**Brake wear** and `pads`.',
    '',
    '1. Inspect the cable.',
    '2. Check the pads.',
    '',
    '| Item | Result |',
    '| --- | --- |',
    '| Brake pads | Check |',
    '',
    '[Reference](https://example.com)',
    '',
    '<img src=x onerror=alert(1)>',
    '',
    '[Unsafe](javascript:alert(1))',
  ].join('\n');
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockResolvedValue(Response.json({ answer: { text, target: null } })),
  );
  render(<AiRouteChat {...props} />);
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'What should I check?');
  await user.click(screen.getByRole('button', { name: 'Send to OpenAI' }));

  const heading = await screen.findByRole('heading', { name: 'Service check', level: 2 });
  const answer = heading.closest<HTMLElement>('.route-chat-answer');
  if (!answer) throw new Error('Markdown heading must be inside an assistant answer');
  expect(within(answer).getByText('Brake wear', { selector: 'strong' })).toBeVisible();
  expect(within(answer).getByText('pads', { selector: 'code' })).toBeVisible();
  expect(within(answer).getAllByRole('listitem')).toHaveLength(2);
  expect(within(answer).getByRole('table')).toBeVisible();
  expect(within(answer).getByRole('link', { name: 'Reference' })).toHaveAttribute(
    'href',
    'https://example.com',
  );
  expect(answer.querySelector('img')).toBeNull();
  expect(answer.querySelector('a[href^="javascript:"]')).toBeNull();
});

it('sends only the previewed facts and bounded follow-up, and focuses local geometry only on click', async () => {
  await i18n.changeLanguage('en');
  const answer = { text: 'The largest climb starts near the beginning.', target: 'largest-climb' };
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ answer }));
  vi.stubGlobal('fetch', fetcher);
  const { rerender } = render(<AiRouteChat {...props} />);
  const user = userEvent.setup();
  const question = 'Where is the largest sustained climb?';
  const composer = screen.getByRole('textbox', { name: 'Your question' });
  await user.type(composer, 'My own draft');
  expect(fetcher).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: question }));
  await screen.findByText(answer.text);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(composer).toHaveValue('My own draft');
  const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
  expect(body.messages).toEqual([{ role: 'user', content: question }]);
  expect(JSON.stringify(body.summary)).not.toMatch(/Private|coordinates|segments/);
  expect(props.onShowOnMap).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Show on map' }));
  expect(props.onShowOnMap).toHaveBeenCalledWith([segment]);
  rerender(<AiRouteChat {...props} open={false} />);
  rerender(<AiRouteChat {...props} />);
  expect(screen.getByText(answer.text)).toBeVisible();
  const input = screen.getByRole('textbox', { name: 'Your question' });
  await user.clear(input);
  await user.keyboard('{Enter}');
  await user.keyboard('How steep?{Shift>}{Enter}{/Shift}Any advice?');
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  expect(fetcher).toHaveBeenCalledOnce();
  await user.keyboard('{Enter}');
  expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)).messages).toEqual([
    { role: 'user', content: question },
    { role: 'assistant', content: answer.text },
    { role: 'user', content: 'How steep?\nAny advice?' },
  ]);
});

it('adapts starting questions and previews a reversal locally without editing the draft', async () => {
  await i18n.changeLanguage('en');
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  const coordinates: Coordinate[] = [
    [11, 47],
    [11.01, 47],
  ];
  const routeWithoutHeights = {
    ...route,
    segments: [coordinates],
    stats: calculateStats([coordinates], 'hiking'),
  };
  const { rerender } = render(<AiRouteChat {...props} route={routeWithoutHeights} />);
  expect(
    screen.getByRole('button', { name: 'What do the available time estimates cover?' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Where is the largest sustained climb?' }),
  ).not.toBeInTheDocument();
  const planning = { points: [], onPreview: vi.fn(), onDismiss: vi.fn(), onApply: vi.fn() };
  rerender(<AiRouteChat {...props} route={null} planning={planning} />);
  expect(screen.getByRole('heading', { name: 'Where should we start?' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'How do I set a start and finish?' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Reverse stop order' })).not.toBeInTheDocument();
  const points = coordinates.map((coordinate, index) => ({
    id: String(index),
    name: `Stop ${index + 1}`,
    coordinate,
    ...(index === 0 && { legMode: 'direct' as const }),
  }));
  rerender(<AiRouteChat {...props} route={null} planning={{ ...planning, points }} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Reverse stop order' }));
  const [reversed, origin] = planning.onPreview.mock.calls[0];
  expect(reversed).toEqual([
    { ...points[1], legMode: 'direct' },
    { id: '0', name: 'Stop 1', coordinate: coordinates[0] },
  ]);
  expect(origin).toBe('reverse');
  expect(planning.onApply).not.toHaveBeenCalled();
  rerender(
    <AiRouteChat
      {...props}
      route={null}
      planning={{ ...planning, points, preview: reversed, previewOrigin: 'reverse' }}
    />,
  );
  const panel = screen.getByRole('region', { name: 'Reversed stop order' });
  expect(
    within(panel)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['Stop 2', 'Stop 1']);
  const review = screen.getByRole('region', { name: 'Review route changes' });
  expect(within(review).getByText('Proposed stop order differs')).toBeVisible();
  await user.click(within(review).getByRole('button', { name: 'Apply stops' }));
  expect(planning.onApply).toHaveBeenCalledExactlyOnceWith(reversed);
  expect(fetcher).not.toHaveBeenCalled();
});

it('keeps a proposed stop private and requires a preview before applying changes', async () => {
  await i18n.changeLanguage('en');
  const coordinate: Coordinate = [0.001, 0.002];
  const point = { id: 'first', name: 'Neutral test stop', coordinate };
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      answer: { text: 'Here are the stops.', target: null, plan: ['P1', 'C1'] },
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  const planning = { points: [point], onPreview: vi.fn(), onDismiss: vi.fn(), onApply: vi.fn() };
  const { rerender } = render(<AiRouteChat {...props} route={null} planning={planning} />);
  const user = userEvent.setup();
  await user.type(
    screen.getByRole('textbox', { name: 'Your question' }),
    'Finish at 52.5200, 13.4050.',
  );
  await user.click(screen.getByRole('button', { name: 'Send to OpenAI' }));
  const preview = await screen.findByRole('button', { name: 'Preview stops on map' });
  const sent = String(fetcher.mock.calls[0]?.[1]?.body);
  expect(JSON.parse(sent)).toMatchObject({ summary: null, pointCount: 1 });
  expect(sent).not.toMatch(/Neutral test stop|0\.001|0\.002/);
  expect(screen.queryByRole('button', { name: 'Apply stops' })).not.toBeInTheDocument();
  expect(planning.onPreview).not.toHaveBeenCalled();
  await user.click(preview);
  const proposed = planning.onPreview.mock.calls[0][0];
  expect(proposed).toEqual([point, expect.objectContaining({ coordinate: [13.405, 52.52] })]);
  expect(planning.onApply).not.toHaveBeenCalled();
  rerender(<AiRouteChat {...props} route={null} planning={{ ...planning, preview: proposed }} />);
  const review = screen.getByRole('region', { name: 'Review route changes' });
  expect(within(review).getByRole('heading')).toHaveFocus();
  expect(within(review).getByText('Added stops: 1')).toBeVisible();
  await user.click(within(review).getByRole('button', { name: 'Apply stops' }));
  expect(planning.onApply).toHaveBeenCalledWith(proposed);
  rerender(
    <AiRouteChat
      {...props}
      route={null}
      planning={{ ...planning, points: [], preview: proposed }}
    />,
  );
  expect(screen.queryByRole('button', { name: 'Apply stops' })).not.toBeInTheDocument();
});

it('explains a rejected route proposal without showing a preview action', async () => {
  await i18n.changeLanguage('en');
  const answer = { text: 'I could not order the stops.', target: null, planUnavailable: true };
  vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(Response.json({ answer })));
  const planning = { points: [], onPreview: vi.fn(), onDismiss: vi.fn(), onApply: vi.fn() };
  render(<AiRouteChat {...props} route={null} planning={planning} />);
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Build a route.{Enter}');
  expect(
    await screen.findByText('No route preview was created. Try asking for one specific change.'),
  ).toBeVisible();
  expect(screen.getByText(answer.text)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Preview stops on map' })).not.toBeInTheDocument();
  expect(planning.onPreview).not.toHaveBeenCalled();
});

it('copies only the answer text and reports clipboard denial', async () => {
  await i18n.changeLanguage('en');
  const user = userEvent.setup();
  const write = vi.spyOn(navigator.clipboard, 'writeText');
  const text = 'Take an extra break.';
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockResolvedValue(Response.json({ answer: { text, target: null } })),
  );
  try {
    render(
      <>
        <Toaster />
        <AiRouteChat {...props} />
      </>,
    );
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'How should I plan?');
    await user.click(screen.getByRole('button', { name: 'Send to OpenAI' }));
    const copy = await screen.findByRole('button', { name: 'Copy answer' });
    await user.click(copy);
    expect(write).toHaveBeenCalledExactlyOnceWith(text);
    await screen.findByText('Answer copied');
    write.mockRejectedValueOnce(new Error('Permission denied'));
    await user.click(copy);
    await screen.findByText('Could not copy the answer. Select the text and copy it manually.');
  } finally {
    write.mockRestore();
  }
});

it('searches only approved names and previews selected matches without applying them', async () => {
  await i18n.changeLanguage('en');
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        answer: {
          text: 'Choose the places.',
          target: null,
          plan: ['L1', 'L2'],
          placeQueries: [
            { name: 'North Park', city: 'Springfield' },
            { name: 'City Museum', city: 'Springfield' },
          ],
        },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        results: [
          [
            { label: 'North Park, west entrance', coordinate: [11, 47] },
            { label: 'North Park, east entrance', coordinate: [11.01, 47] },
          ],
          [{ label: 'City Museum', coordinate: [11.02, 47] }],
        ],
      }),
    );
  vi.stubGlobal('fetch', fetcher);
  const planning = { points: [], onPreview: vi.fn(), onDismiss: vi.fn(), onApply: vi.fn() };
  render(<AiRouteChat {...props} route={null} planning={planning} />);
  const user = userEvent.setup();
  await user.type(
    screen.getByRole('textbox', { name: 'Your question' }),
    'From North Park to City Museum in Springfield.{Enter}',
  );
  const search = await screen.findByRole('button', { name: 'Find places' });
  expect(fetcher).toHaveBeenCalledOnce();
  await user.click(search);
  expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toEqual({
    action: 'find-places',
    provider: 'openai',
    model: 'gpt-4.1-mini',
    names: ['North Park, Springfield', 'City Museum, Springfield'],
  });
  const preview = await screen.findByRole('button', { name: 'Preview stops on map' });
  expect(preview).toBeDisabled();
  await user.selectOptions(screen.getByRole('combobox', { name: 'North Park, Springfield' }), '1');
  expect(preview).toBeDisabled();
  await user.selectOptions(screen.getByRole('combobox', { name: 'City Museum, Springfield' }), '0');
  await user.click(preview);
  expect(planning.onPreview).toHaveBeenCalledWith([
    expect.objectContaining({ name: 'North Park, east entrance', coordinate: [11.01, 47] }),
    expect.objectContaining({ name: 'City Museum', coordinate: [11.02, 47] }),
  ]);
  expect(planning.onApply).not.toHaveBeenCalled();
});

it('shows request errors in Sonner and keeps the question available to retry', async () => {
  await i18n.changeLanguage('en');
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ error: { code: 'incomplete-chat' } }, { status: 502 }))
    .mockResolvedValueOnce(Response.json({ answer: { text: 'Allow extra time.', target: null } }));
  vi.stubGlobal('fetch', fetcher);
  render(
    <>
      <Toaster />
      <AiRouteChat {...props} />
    </>,
  );
  const user = userEvent.setup();
  const input = screen.getByRole('textbox', { name: 'Your question' });
  await user.type(input, 'How long?');
  await user.click(screen.getByRole('button', { name: 'Send to OpenAI' }));
  expect(
    (await screen.findByText('The AI reply was cut short. Try a more specific question.')).closest(
      '[data-sonner-toast]',
    ),
  ).not.toBeNull();
  expect(input).toHaveValue('');
  expect(screen.getByText('How long?', { exact: false })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  const answer = await screen.findByText('Allow extra time.');
  expect(answer).toBeVisible();
  await user.type(input, 'An unsent draft');
  await user.click(screen.getByRole('button', { name: 'More chat actions' }));
  await user.click(screen.getByRole('menuitem', { name: 'Clear chat' }));
  const confirmation = screen.getByRole('dialog', { name: 'Clear chat?' });
  await user.click(within(confirmation).getByRole('button', { name: 'Cancel' }));
  expect(answer).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'More chat actions' }));
  await user.click(screen.getByRole('menuitem', { name: 'Clear chat' }));
  await user.click(
    within(screen.getByRole('dialog', { name: 'Clear chat?' })).getByRole('button', {
      name: 'Clear chat',
    }),
  );
  expect(answer).not.toBeInTheDocument();
  expect(input).toHaveValue('');
  expect(props.onClearMap).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[1]?.[1]?.body).toBe(fetcher.mock.calls[0]?.[1]?.body);
});

it.each(['single', 'double'])('does not resend on a %s Stop click', async (click) => {
  await i18n.changeLanguage('en');
  let resolveFirst!: (response: Response) => void;
  const first = new Promise<Response>((resolve) => {
    resolveFirst = resolve;
  });
  const fetcher = vi
    .fn<typeof fetch>()
    .mockReturnValueOnce(first)
    .mockImplementation(async () =>
      Response.json({ answer: { text: 'New answer', target: null } }),
    );
  vi.stubGlobal('fetch', fetcher);
  render(<AiRouteChat {...props} />);
  const user = userEvent.setup();
  const input = screen.getByRole('textbox', { name: 'Your question' });
  await user.type(input, 'How long?{Enter}');
  const stop = screen.getByRole('button', { name: 'Stop response' });
  if (click === 'single') expect(fireEvent.click(stop)).toBe(false);
  else await user.dblClick(stop);
  expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(input).toHaveValue('How long?');
  expect(screen.getByRole('button', { name: 'Send to OpenAI' })).not.toBe(stop);
  await act(async () =>
    resolveFirst(Response.json({ answer: { text: 'Cancelled answer', target: null } })),
  );
  expect(screen.queryByText('Cancelled answer')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Send to OpenAI' }));
  expect(await screen.findByText('New answer')).toBeVisible();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('aborts a stale request, ignores its late answer, and requires an explicit context update', async () => {
  await i18n.changeLanguage('en');
  let resolveResponse!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => {
    resolveResponse = resolve;
  });
  const fetcher = vi.fn<typeof fetch>(() => response);
  vi.stubGlobal('fetch', fetcher);
  const { rerender } = render(<AiRouteChat {...props} />);
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'How long?');
  await user.click(screen.getByRole('button', { name: 'Send to OpenAI' }));
  expect(screen.getByRole('textbox', { name: 'Your question' })).toHaveValue('');
  expect(screen.getByText('How long?', { exact: false })).toBeVisible();
  rerender(<AiRouteChat {...props} stopsMinutes={15} />);
  expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  await act(async () =>
    resolveResponse(Response.json({ answer: { text: 'Stale answer', target: null } })),
  );
  expect(screen.queryByText('Stale answer')).not.toBeInTheDocument();
  expect(screen.getByText('Route changed')).toBeVisible();
  expect(screen.queryByRole('textbox', { name: 'Your question' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Continue with updated route' }));
  const input = screen.getByRole('textbox', { name: 'Your question' });
  expect(input).toHaveFocus();
  expect(input).toHaveValue('How long?');
  expect(screen.queryByText('Route changed')).not.toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledOnce();
});

it('keeps the waiting status visible without showing provisional text before the final answer', async () => {
  await i18n.changeLanguage('en');
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(value) {
      controller = value;
    },
  });
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } }));
  vi.stubGlobal('fetch', fetcher);
  render(<AiRouteChat {...props} />);
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'How should I plan?');
  await user.click(screen.getByRole('button', { name: 'Send to OpenAI' }));
  await act(async () => controller.enqueue(encoder.encode('{"delta":"Allow a short "}\n')));
  expect(screen.getByRole('status')).toHaveTextContent('AI is replying');
  expect(screen.queryByText('Allow a short')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Copy answer' })).not.toBeInTheDocument();
  await act(async () => {
    controller.enqueue(
      encoder.encode('{"reset":true}\n{"answer":{"text":"Allow a longer break.","target":null}}\n'),
    );
    controller.close();
  });
  expect(await screen.findByText('Allow a longer break.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Copy answer' })).toBeVisible();
});

it('discards provisional stream text when the provider reports an error', async () => {
  await i18n.changeLanguage('en');
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockResolvedValue(
      new Response('{"delta":"Provisional text"}\n{"error":{"code":"timeout"}}\n', {
        headers: { 'Content-Type': 'application/x-ndjson' },
      }),
    ),
  );
  render(<AiRouteChat {...props} />);
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'How should I plan?');
  await user.click(screen.getByRole('button', { name: 'Send to OpenAI' }));
  await screen.findByRole('button', { name: 'Try again' });
  expect(screen.queryByText('Provisional text')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Copy answer' })).not.toBeInTheDocument();
});

it('keeps older replies and pinned conditions locally but sends only current bounded history', async () => {
  const olderReply = { text: 'The earlier climb is marked.', target: 'largest-climb' };
  let response = 0;
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({
      answer: response++ === 0 ? olderReply : { text: `Reply ${response}`, target: null },
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  const { rerender } = render(<AiRouteChat {...props} />);
  const user = userEvent.setup();
  const actions = screen.getByRole('button', { name: 'More chat actions' });
  await user.click(actions);
  await user.click(screen.getByRole('menuitem', { name: 'Pinned conditions' }));
  const editor = screen.getByRole('dialog', { name: 'Pinned conditions' });
  expect(within(editor).getByPlaceholderText('For example: avoid steep climbs')).toBeVisible();
  expect(within(editor).getByText(/go to OpenAI only when you send a chat message/)).toBeVisible();
  await user.type(
    within(editor).getByRole('textbox', { name: 'Condition 1' }),
    'At most four hours',
  );
  await user.type(within(editor).getByRole('textbox', { name: 'Condition 2' }), 'No steep climbs');
  await user.click(within(editor).getByRole('button', { name: 'Done' }));
  expect(fetcher).not.toHaveBeenCalled();

  async function send(question: string, reply: string) {
    fireEvent.change(screen.getByRole('textbox', { name: 'Your question' }), {
      target: { value: question },
    });
    await user.click(screen.getByRole('button', { name: 'Send to OpenAI' }));
    await screen.findByText(reply);
  }
  await send('Where is the climb?', olderReply.text);
  expect(screen.getByRole('button', { name: 'Show on map' })).toBeVisible();
  rerender(<AiRouteChat {...props} stopsMinutes={15} />);
  rerender(<AiRouteChat {...props} />);
  expect(screen.getByText('Route changed')).toBeVisible();
  rerender(<AiRouteChat {...props} stopsMinutes={15} />);
  await user.click(screen.getByRole('button', { name: 'Continue with updated route' }));
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.getByText(olderReply.text)).toBeVisible();
  expect(screen.getByText('Earlier route context')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Show on map' })).not.toBeInTheDocument();

  await send('First question', 'Reply 2');
  await send('Second question', 'Reply 3');
  await send('Third question', 'Reply 4');
  await send('Fourth question', 'Reply 5');
  const firstAfterUpdate = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
  const latest = JSON.parse(String(fetcher.mock.calls[4][1]?.body));
  expect(firstAfterUpdate.messages).toEqual([{ role: 'user', content: 'First question' }]);
  expect(firstAfterUpdate.summary.pauseSeconds).toBe(900);
  expect(firstAfterUpdate.conditions).toEqual(['At most four hours', 'No steep climbs']);
  expect(latest.messages.map(({ content }: { content: string }) => content)).toEqual([
    'Second question',
    'Reply 3',
    'Third question',
    'Reply 4',
    'Fourth question',
  ]);
  expect(latest.conditions).toEqual(['At most four hours', 'No steep climbs']);
  await user.click(actions);
  await user.click(screen.getByRole('menuitem', { name: 'Clear chat' }));
  await user.click(
    within(screen.getByRole('dialog', { name: 'Clear chat?' })).getByRole('button', {
      name: 'Clear chat',
    }),
  );
  await user.click(actions);
  await user.click(screen.getByRole('menuitem', { name: 'Pinned conditions' }));
  expect(
    within(screen.getByRole('dialog', { name: 'Pinned conditions' })).getByRole('textbox', {
      name: 'Condition 1',
    }),
  ).toHaveValue('');
});
