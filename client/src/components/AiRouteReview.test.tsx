import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { PlannedRoute } from '../domain/types';
import i18n from '../i18n';
import { AiRouteReview } from './AiRouteReview';

const route: PlannedRoute = {
  id: 'test-route',
  name: 'Private route',
  description: 'Local notes',
  activity: 'hiking',
  source: 'gpx',
  segments: [
    [
      [11, 47],
      [12, 48],
    ],
  ],
  waypoints: [],
  stats: { distance: 2000, duration: 1800 },
  createdAt: '2026-12-02',
  updatedAt: '2026-12-02',
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  void i18n.changeLanguage('en');
});

it('cancels a pending review when route geometry changes even with identical summary fields', async () => {
  await i18n.changeLanguage('en');
  let resolveResponse!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => {
    resolveResponse = resolve;
  });
  const fetcher = vi.fn<typeof fetch>(() => response);
  vi.stubGlobal('fetch', fetcher);
  const props = {
    connection: { provider: 'openai' as const, model: 'gpt-4.1-mini', key: 'synthetic' },
    route,
    timing: { moving: 1800, movingRange: { lower: 1500, upper: 2400 } },
    waypoints: route.waypoints,
    stopsMinutes: 2,
    online: true,
    returnFocusRef: { current: null },
    onClose: vi.fn(),
    onContinueInChat: vi.fn(),
  };
  const { rerender } = render(<AiRouteReview {...props} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Get quick review' }));
  const request = fetcher.mock.calls[0]?.[1];
  expect(request?.signal?.aborted).toBe(false);

  rerender(
    <AiRouteReview
      {...props}
      route={{
        ...route,
        segments: [
          [
            [11, 47],
            [12, 49],
          ],
        ],
      }}
    />,
  );
  expect(request?.signal?.aborted).toBe(true);
  expect(props.onClose).toHaveBeenCalledOnce();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await act(async () => resolveResponse(Response.json({ text: 'Stale recommendation' })));
  rerender(<AiRouteReview {...props} key="new-review" />);
  expect(screen.queryByText('Stale recommendation')).not.toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledOnce();
});

it.each([
  ['en', 'Get quick review', 'Quick route review', 'Ask follow-up questions in Route chat'],
  [
    'ru',
    'Получить быструю оценку',
    'Быстрая оценка маршрута',
    'Задать уточняющие вопросы в чате о маршруте',
  ],
] as const)(
  'keeps the review flow in %s and offers a chat follow-up',
  async (language, submit, title, followUp) => {
    await i18n.changeLanguage(language);
    const response = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        review: {
          pace: 'Pace review',
          breaks: 'Break review',
          buffer: 'Time buffer review',
          limitations: 'Limits review',
        },
      }),
    );
    vi.stubGlobal('fetch', response);
    const onContinueInChat = vi.fn();
    render(
      <AiRouteReview
        connection={{ provider: 'openai', model: 'gpt-6-luna', key: 'synthetic' }}
        route={route}
        timing={{ moving: 1800, movingRange: { lower: 1500, upper: 2400 } }}
        waypoints={route.waypoints}
        stopsMinutes={2}
        online
        returnFocusRef={{ current: null }}
        onClose={vi.fn()}
        onContinueInChat={onContinueInChat}
      />,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: submit }));
    expect(String(response.mock.calls[0]?.[1]?.body)).toContain(`"language":"${language}"`);
    expect(await screen.findByRole('dialog', { name: title })).toBeVisible();
    expect(screen.getByText('Pace review')).toBeVisible();
    await user.click(screen.getByRole('button', { name: followUp }));
    expect(onContinueInChat).toHaveBeenCalledWith(
      language === 'ru'
        ? 'Можешь подробнее объяснить эти рекомендации?'
        : 'Can you explain these recommendations in more detail?',
      language === 'ru'
        ? 'Темп и нагрузка: Pace review\nРаспределение пауз: Break review\nЗапас времени: Time buffer review\nЧто остаётся неизвестным: Limits review'
        : 'Pace and effort: Pace review\nBreak planning: Break review\nTime buffer: Time buffer review\nWhat remains uncertain: Limits review',
    );
  },
);
