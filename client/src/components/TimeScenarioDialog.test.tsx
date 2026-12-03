import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from '../i18n';
import type { PlannedRoute } from '../domain/types';
import type { PersonalTimeOptions } from '../domain/time';
import { TimeScenarioDialog } from './TimeScenarioDialog';

const route: PlannedRoute = {
  id: 'private-id',
  name: 'Private route',
  description: 'Private notes',
  departureLocal: '2026-12-02T08:30',
  source: 'gpx',
  activity: 'hiking',
  segments: [
    [
      [11, 47],
      [12, 48],
    ],
  ],
  waypoints: [],
  stats: { distance: 5000, duration: 3600 },
  createdAt: '2026-12-02',
  updatedAt: '2026-12-02',
};
const options: PersonalTimeOptions = {
  speedKmh: 5,
  stopsMinutes: 10,
  fitness: 'regular',
  surface: 'paved',
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('formats a raw Russian comparison response before displaying it', async () => {
  await i18n.changeLanguage('ru');
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      Response.json({ explanation: 'Верхняя оценка — 13 896 секунд против 28 489 секунд.' }),
    );
  vi.stubGlobal('fetch', fetcher);
  render(
    <TimeScenarioDialog
      route={route}
      options={options}
      connection={{ provider: 'openrouter', model: 'openai/gpt-6-luna', key: 'synthetic' }}
      online
      returnFocusRef={{ current: null }}
      onClose={vi.fn()}
    />,
  );
  const user = userEvent.setup();
  const pauses = screen.getByRole('textbox', { name: 'Паузы (мин)' });
  await user.clear(pauses);
  await user.type(pauses, '25');
  await user.click(screen.getByRole('button', { name: 'Объяснить сравнение с ИИ' }));
  expect(await screen.findByText('Верхняя оценка — 3 ч 52 мин против 7 ч 55 мин.')).toBeVisible();
});

it('compares total pauses locally offline without changing the current plan', async () => {
  await i18n.changeLanguage('en');
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  render(
    <TimeScenarioDialog
      route={route}
      options={options}
      connection={null}
      online={false}
      returnFocusRef={{ current: null }}
      onClose={vi.fn()}
    />,
  );
  const user = userEvent.setup();
  const fields = screen.getByRole('group', { name: 'Alternative plan settings' });
  const pauses = within(fields).getByRole('textbox', { name: 'Pauses (min)' });
  await user.clear(pauses);
  await user.type(pauses, '25');
  expect(screen.getByText('Upper estimate: 15 min longer')).toBeInTheDocument();
  expect(
    within(screen.getByRole('region', { name: 'Current plan' })).getByText('10 min'),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole('region', { name: 'Alternative plan' })).getByText('25 min'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Explain comparison with AI' }),
  ).not.toBeInTheDocument();
  expect(fetcher).not.toHaveBeenCalled();
});

it('plans backward locally from the current upper estimate including its pauses once', async () => {
  await i18n.changeLanguage('en');
  const resolved = Intl.DateTimeFormat().resolvedOptions();
  vi.setSystemTime(new Date(2026, 11, 2, 12));
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    ...resolved,
    timeZone: 'UTC',
  });
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  render(
    <TimeScenarioDialog
      route={route}
      options={options}
      connection={{ provider: 'openai', model: 'gpt-6-luna', key: 'synthetic' }}
      online
      returnFocusRef={{ current: null }}
      onClose={vi.fn()}
    />,
  );

  const user = userEvent.setup();
  const deadline = screen.getByRole('button', { name: 'Desired arrival deadline' });
  await user.click(deadline);
  const picker = screen.getByRole('dialog', { name: 'Desired arrival deadline' });
  await user.click(within(picker).getByRole('button', { name: /December 3rd, 2026/ }));
  const time = within(picker).getByLabelText('Arrival time');
  expect(time).toHaveValue('09:00');
  fireEvent.change(time, { target: { value: '00:30' } });
  const result = within(screen.getByRole('dialog', { name: 'Compare time scenarios' })).getByRole(
    'status',
  );
  expect(result).toHaveTextContent('Latest departure: Dec 2, 2026, 10:56 PM (UTC+00:00)');
  await user.click(within(picker).getByRole('button', { name: 'Now' }));
  expect(time).toHaveValue('12:00');
  await user.click(within(picker).getByRole('button', { name: 'Clear' }));
  expect(deadline).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText(/^Latest departure:/)).not.toBeInTheDocument();
  expect(fetcher).not.toHaveBeenCalled();
});

it.each<{ route: PlannedRoute; options: PersonalTimeOptions }>([
  {
    route: {
      ...route,
      segments: [
        ...route.segments,
        [
          [13, 49],
          [14, 50],
        ],
      ],
    },
    options,
  },
  { route, options: { ...options, speedKmh: 0 } },
])('shows unavailable for a gapped track or missing estimate (%#)', async (props) => {
  await i18n.changeLanguage('en');
  render(
    <TimeScenarioDialog
      {...props}
      connection={null}
      online={false}
      returnFocusRef={{ current: null }}
      onClose={vi.fn()}
    />,
  );
  const deadline = screen.getByLabelText('Desired arrival deadline');
  expect(deadline).toBeDisabled();
  expect(deadline).toHaveAccessibleDescription(/Latest departure unavailable/);
});

it('only sends the two displayed time ranges on request and removes stale explanations when edited', async () => {
  await i18n.changeLanguage('en');
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ explanation: 'The alternative has more reserve.' }));
  vi.stubGlobal('fetch', fetcher);
  render(
    <TimeScenarioDialog
      route={route}
      options={options}
      connection={{ provider: 'openai', model: 'gpt-6-luna', key: 'synthetic' }}
      online
      returnFocusRef={{ current: null }}
      onClose={vi.fn()}
    />,
  );
  const user = userEvent.setup();
  const pace = screen.getByRole('textbox', { name: 'Walking pace (min/km)' });
  const explain = screen.getByRole('button', { name: 'Explain comparison with AI' });
  expect(explain).toBeDisabled();
  expect(explain).toHaveAccessibleDescription(
    'Both plans are identical. Change the alternative pace or pause time to compare them.',
  );
  await user.clear(pace);
  await user.type(pace, '15,5');
  expect(screen.getByText(/^Upper estimate: .* longer$/)).toBeInTheDocument();
  expect(explain).toBeEnabled();
  expect(fetcher).not.toHaveBeenCalled();
  await user.click(explain);
  expect(await screen.findByText('The alternative has more reserve.')).toBeVisible();
  const body = fetcher.mock.calls[0]?.[1]?.body;
  const scenario = {
    movingSeconds: expect.any(Number),
    pauseSeconds: 600,
    lowerSeconds: expect.any(Number),
    upperSeconds: expect.any(Number),
  };
  expect(JSON.parse(String(body))).toEqual({
    action: 'compare',
    provider: 'openai',
    model: 'gpt-6-luna',
    language: 'en',
    comparison: { activity: 'hiking', current: scenario, alternative: scenario },
  });
  await user.clear(pace);
  expect(screen.queryByText('The alternative has more reserve.')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Explain comparison with AI' })).toBeDisabled();
  expect(fetcher).toHaveBeenCalledOnce();
});
