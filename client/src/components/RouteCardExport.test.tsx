import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RouteCardExport } from './RouteCardExport';
import { Toaster } from './ui/sonner';
import { generateRouteCard } from '../services/routeCard';
import type { PlannedRoute } from '../domain/types';
import i18n from '../i18n';
import { PREFERENCES_KEY } from '../domain/preferences';
import { AI_PROVIDERS } from '../services/connectors/aiAssistant';

vi.mock('../services/routeCard', () => ({ generateRouteCard: vi.fn() }));
const route: PlannedRoute = {
  id: 'route',
  name: 'Forest walk',
  description: '',
  activity: 'hiking',
  segments: [
    [
      [11, 47, 100],
      [11.1, 47, 130],
    ],
  ],
  waypoints: [],
  stats: { distance: 12400, duration: 600, ascent: 30 },
  source: 'gpx',
  createdAt: '',
  updatedAt: '',
};
const blob = new Blob(['png'], { type: 'image/png' });
const connection = {
  provider: 'openai',
  model: AI_PROVIDERS.openai.models[0],
  key: 'synthetic',
} as const;
const revoke = vi.fn();
beforeEach(async () => {
  render(<Toaster />);
  localStorage.removeItem(PREFERENCES_KEY);
  await i18n.changeLanguage('en');
  vi.mocked(generateRouteCard).mockReset().mockResolvedValue(blob);
  revoke.mockClear();
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:card'), revokeObjectURL: revoke }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  localStorage.removeItem(PREFERENCES_KEY);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps privacy guidance compact, accessible and expandable without generating', async () => {
  const user = userEvent.setup();
  render(<RouteCardExport route={route} />);
  const details = screen.getByText('Privacy details').closest('details');
  expect(details).not.toHaveAttribute('open');
  expect(screen.getByText('0 shows the whole route. Only the image is changed.')).toBeVisible();
  expect(screen.getByRole('spinbutton')).toHaveAttribute(
    'aria-describedby',
    'route-card-privacy-hint',
  );
  await user.click(screen.getByText('Privacy details'));
  expect(details).toHaveAttribute('open');
  expect(screen.getByText(/Hides all route portions/)).toBeVisible();
  expect(generateRouteCard).not.toHaveBeenCalled();
});

it('requests AI suggestions explicitly with anonymous facts and applies each part separately', async () => {
  const user = userEvent.setup();
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      suggestion: {
        title: 'A hike on the horizon',
        caption: 'A 12.4 km hike is on the plan.',
        template: 'minimal',
        accent: 'teal',
        metrics: ['durationSeconds'],
      },
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  render(
    <RouteCardExport
      route={{ ...route, description: 'Private notes' }}
      connection={connection}
      online
    />,
  );
  const title = screen.getByRole('textbox', { name: 'Image title' });
  const caption = screen.getByRole('textbox', { name: 'Publication caption' });
  const privacy = screen.getByText('Data sent to OpenAI').closest('details');
  expect(privacy).not.toHaveAttribute('open');
  await user.click(screen.getByText('Data sent to OpenAI'));
  expect(screen.getByText(/No names, notes, track, stops or dates are sent/)).toBeVisible();
  await user.click(screen.getByRole('radio', { name: 'Inspiring' }));
  expect(fetcher).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Suggest with AI' }));
  await screen.findByText('A hike on the horizon');
  expect(fetcher).toHaveBeenCalledOnce();
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
    provider: 'openai',
    model: connection.model,
    action: 'social',
    language: 'en',
    facts: {
      activity: 'hiking',
      format: 'post',
      tone: 'inspiring',
      distanceMetres: 12400,
      durationSeconds: 600,
    },
  });
  expect(title).toHaveValue(route.name);
  expect(caption).not.toHaveValue('A 12.4 km hike is on the plan.');
  await user.click(screen.getByRole('button', { name: 'Apply caption' }));
  expect(caption).toHaveValue('A 12.4 km hike is on the plan.');
  expect(screen.getByRole('button', { name: 'Applied: Publication caption' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  expect(title).toHaveValue(route.name);
  await user.click(screen.getByRole('button', { name: 'Apply title' }));
  expect(title).toHaveValue('A hike on the horizon');
  expect(screen.getByRole('radio', { name: 'Adventure' })).toHaveAttribute('data-state', 'on');
  await user.click(screen.getByRole('button', { name: 'Apply design' }));
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  await screen.findByRole('img', { name: 'Generated route image' });
  expect(generateRouteCard).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'A hike on the horizon',
      template: 'minimal',
      accent: 'teal',
      privacyRadius: 0,
      segments: route.segments,
      metrics: [{ label: 'Time estimate', value: '10 min' }],
    }),
    expect.any(AbortSignal),
  );
  expect(caption).toHaveValue('A 12.4 km hike is on the plan.');
  expect(screen.getByRole('button', { name: 'All suggestions applied.' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  fireEvent.change(caption, { target: { value: 'My own caption' } });
  expect(screen.getByRole('button', { name: 'Apply caption' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Generate another' })).toBeEnabled();
});

it('cancels suggestions when switching format and leaves local export available offline', async () => {
  const user = userEvent.setup();
  const fetcher = vi.fn<typeof fetch>(() => new Promise(() => {}));
  vi.stubGlobal('fetch', fetcher);
  const { rerender } = render(<RouteCardExport route={route} connection={connection} online />);
  const suggest = screen.getByRole('button', { name: 'Suggest with AI' });
  await user.click(suggest);
  expect(screen.getByRole('button', { name: 'Preparing AI suggestions…' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  expect(suggest).toHaveFocus();
  await user.click(suggest);
  const signal = fetcher.mock.calls[1]?.[1]?.signal;
  expect(signal?.aborted).toBe(false);
  await user.click(screen.getByRole('radio', { name: /Story/ }));
  expect(signal?.aborted).toBe(true);
  rerender(<RouteCardExport route={route} connection={connection} online={false} />);
  expect(screen.getByRole('button', { name: 'Suggest with AI' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  expect(await screen.findByRole('img', { name: 'Generated route image' })).toBeVisible();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('rejects an unusable AI response and allows a retry without changing the draft', async () => {
  const user = userEvent.setup();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ suggestion: { title: 'Incomplete' } }))
    .mockResolvedValueOnce(
      Response.json({
        suggestion: {
          title: 'A day out',
          caption: 'A hike to look forward to.',
          template: 'adventure',
          accent: 'blue',
          metrics: ['distanceMetres'],
        },
      }),
    );
  vi.stubGlobal('fetch', fetcher);
  render(<RouteCardExport route={route} connection={connection} online />);
  await user.click(screen.getByRole('button', { name: 'Suggest with AI' }));
  expect(
    await screen.findByText(
      'The AI provider returned no usable social media suggestion. Try again.',
    ),
  ).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Apply title' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('A day out')).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Image title' })).toHaveValue(route.name);
});

it('shows accent color swatches without text and keeps their accessible names', () => {
  render(<RouteCardExport route={route} />);
  const selected = screen.getByRole('radio', { name: 'Forest green' });
  expect(selected).toHaveAttribute('data-state', 'on');
  expect(selected.querySelector('svg')).toBeInTheDocument();
  for (const name of [
    'Forest green',
    'Lake blue',
    'Sunset orange',
    'Lagoon turquoise',
    'Heather violet',
    'Berry pink',
  ]) {
    const option = screen.getByRole('radio', { name });
    expect(option).not.toHaveTextContent(name);
    expect(option.querySelector('.route-card-swatch')).toBeInTheDocument();
  }
});

it('uses the added accent color when generating the route image', async () => {
  const user = userEvent.setup();
  render(<RouteCardExport route={route} />);
  await user.click(screen.getByRole('radio', { name: 'Lagoon turquoise' }));
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  await screen.findByRole('img', { name: 'Generated route image' });
  expect(generateRouteCard).toHaveBeenCalledWith(
    expect.objectContaining({ accent: 'teal' }),
    expect.any(AbortSignal),
  );
});

it('generates on button press, downloads the same PNG, and preserves the route', async () => {
  const original = JSON.stringify(route);
  const user = userEvent.setup();
  render(<RouteCardExport route={route} elevationGain={30} />);
  expect(generateRouteCard).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Download PNG' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  expect(await screen.findByRole('img', { name: 'Generated route image' })).toHaveAttribute(
    'src',
    'blob:card',
  );
  expect(generateRouteCard).toHaveBeenCalledWith(
    expect.objectContaining({
      format: 'post',
      theme: 'light',
      privacyRadius: 0,
      title: 'Forest walk',
      activity: 'hiking',
      plannedLabel: 'Planned route',
      metrics: [
        { label: 'Distance', value: '12.4 km' },
        { label: 'Elevation gain', value: '30 m' },
      ],
    }),
    expect.any(AbortSignal),
  );
  await user.click(screen.getByRole('button', { name: 'Download PNG' }));
  const click = vi.mocked(HTMLAnchorElement.prototype.click);
  expect(click.mock.instances[0]).toHaveAttribute('download', 'Forest walk-post.png');
  expect(click.mock.instances[0]).toHaveAttribute('href', 'blob:card');
  expect(generateRouteCard).toHaveBeenCalledOnce();
  expect(JSON.stringify(route)).toBe(original);
});

it('invalidates the preview after settings change, validates privacy and localizes requests', async () => {
  const user = userEvent.setup();
  render(<RouteCardExport route={route} />);
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  await screen.findByRole('img');
  fireEvent.change(
    screen.getByRole('spinbutton', { name: 'Hide around start and finish (metres)' }),
    { target: { value: '500' } },
  );
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(revoke).toHaveBeenCalledWith('blob:card');
  expect(generateRouteCard).toHaveBeenCalledOnce();
  await user.click(screen.getByRole('radio', { name: /Story/ }));
  await user.click(screen.getByRole('radio', { name: 'Dark' }));
  await act(async () => {
    await i18n.changeLanguage('ru');
  });
  await user.click(screen.getByRole('button', { name: 'Обновить превью' }));
  await screen.findByRole('img');
  expect(generateRouteCard).toHaveBeenLastCalledWith(
    expect.objectContaining({
      format: 'story',
      theme: 'dark',
      privacyRadius: 500,
      activityLabel: 'Пеший поход',
      plannedLabel: 'План маршрута',
    }),
    expect.any(AbortSignal),
  );
  const radius = screen.getByRole('spinbutton');
  for (const value of ['', '-1', '10001', '1.5']) {
    fireEvent.change(radius, { target: { value } });
    expect(screen.getByRole('button', { name: 'Обновить превью' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('от 0 до 10000');
  }
});

it('announces pending work, cancels, reports errors and retries', async () => {
  let resolve!: (blob: Blob) => void;
  vi.mocked(generateRouteCard).mockReturnValueOnce(
    new Promise((yes) => {
      resolve = yes;
    }),
  );
  const user = userEvent.setup();
  render(<RouteCardExport route={route} />);
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  expect(screen.getByRole('status')).toHaveTextContent('Generating image…');
  const signal = vi.mocked(generateRouteCard).mock.calls[0][1];
  await user.click(screen.getByRole('button', { name: 'Cancel generation' }));
  expect(signal.aborted).toBe(true);
  await act(async () => {
    resolve(blob);
  });
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  vi.mocked(generateRouteCard).mockRejectedValueOnce(
    new Error('No route remains visible. Reduce the privacy radius.'),
  );
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No route remains visible');
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  await screen.findByRole('img');
});

it('shares only when supported, ignores share cancellation, and retains download on failure', async () => {
  const share = vi
    .fn()
    .mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'))
    .mockRejectedValueOnce(new Error('Failed'));
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  Object.defineProperty(navigator, 'canShare', { value: vi.fn(() => true), configurable: true });
  const user = userEvent.setup();
  const { unmount } = render(<RouteCardExport route={route} />);
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  await screen.findByRole('img');
  await user.click(screen.getByRole('button', { name: 'Share image' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Share image' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Download it instead');
  expect(share).toHaveBeenCalledWith({ files: [expect.any(File)] });
  expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Share image' })).toBeEnabled());
  unmount();
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'canShare');
});

it('offers templates, square output and privacy presets, and restores settings without the title', async () => {
  const user = userEvent.setup();
  const { unmount } = render(<RouteCardExport route={route} elevationGain={30} />);
  await user.click(screen.getByRole('radio', { name: 'Relief' }));
  await user.click(screen.getByRole('radio', { name: 'Lake blue' }));
  await user.click(screen.getByRole('radio', { name: /^Square/ }));
  await user.click(screen.getByRole('radio', { name: '500 m' }));
  expect(screen.getByText('Start and finish zones are hidden.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  expect(await screen.findByRole('img')).toHaveAttribute('height', '1080');
  expect(generateRouteCard).toHaveBeenLastCalledWith(
    expect.objectContaining({
      template: 'elevation',
      accent: 'blue',
      format: 'square',
      privacyRadius: 500,
    }),
    expect.any(AbortSignal),
  );
  unmount();
  render(
    <RouteCardExport
      route={{
        ...route,
        name: 'New route',
        segments: [
          [
            [11, 47],
            [11.1, 47],
          ],
        ],
      }}
    />,
  );
  expect(screen.getByRole('radio', { name: 'Relief' })).toBeDisabled();
  expect(screen.getByRole('radio', { name: 'Adventure' })).toHaveAttribute('data-state', 'on');
  expect(screen.getByRole('radio', { name: 'Lake blue' })).toHaveAttribute('data-state', 'on');
  expect(screen.getByRole('spinbutton')).toHaveValue(500);
  expect(screen.getByRole('textbox', { name: 'Image title' })).toHaveValue('New route');
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
});

// it('copies only the selected caption metrics and allows manual copying after failure', async () => {
//   const user = userEvent.setup();
//   const { unmount } = render(<RouteCardExport route={route} elevationGain={30} />);
//   const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
//   expect(screen.getByRole('textbox', { name: 'Publication caption' })).toHaveValue(
//     'Forest walk\nPlanned route · Hiking\nDistance: 12.4 km\nElevation gain: 30 m',
//   );
//   await user.click(screen.getByRole('checkbox', { name: 'Distance' }));
//   await user.click(screen.getByRole('button', { name: 'Copy caption' }));
//   expect(writeText).toHaveBeenCalledWith(
//     'Forest walk\nPlanned route · Hiking\nElevation gain: 30 m',
//   );
//   expect(screen.getByText('Caption copied.')).toBeVisible();
//   writeText.mockRejectedValueOnce(new Error('Permission denied'));
//   await user.click(screen.getByRole('button', { name: 'Copy caption' }));
//   expect(screen.getByRole('alert')).toHaveTextContent('copy it manually');
//   expect(screen.getByRole('textbox', { name: 'Publication caption' })).toHaveAttribute('readonly');
//   expect(generateRouteCard).not.toHaveBeenCalled();
//   unmount();
// });

it('does not present missing statistics in the caption and keeps safe-zone guides out of requests', async () => {
  const user = userEvent.setup();
  render(<RouteCardExport route={{ ...route, stats: { distance: NaN, duration: NaN } }} />);
  await user.click(screen.getByRole('checkbox', { name: 'Time estimate' }));
  expect(screen.getByRole('textbox', { name: 'Publication caption' })).toHaveValue(
    'Forest walk\nPlanned route · Hiking',
  );
  await user.click(screen.getByRole('radio', { name: /^Story/ }));
  await user.click(screen.getByRole('checkbox', { name: 'Show story safe zones' }));
  expect(document.querySelector('.route-card-safe-zones')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  await screen.findByRole('img');
  expect(generateRouteCard).toHaveBeenLastCalledWith(
    expect.not.objectContaining({ showSafeZones: true }),
    expect.any(AbortSignal),
  );
});

it('ignores stale clipboard completion after title changes and unmount', async () => {
  const user = userEvent.setup();
  let resolve!: () => void;
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  const { unmount } = render(<RouteCardExport route={route} />);
  await user.click(screen.getByRole('button', { name: 'Copy caption' }));
  expect(screen.getByRole('button', { name: 'Copying…' })).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox', { name: 'Image title' }), {
    target: { value: 'New title' },
  });
  await act(async () => resolve());
  expect(screen.queryByText('Caption copied.')).not.toBeInTheDocument();
  writeText.mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  await user.click(screen.getByRole('button', { name: 'Copy caption' }));
  unmount();
  await act(async () => resolve());
});

it('keeps exporting available when settings storage fails', async () => {
  const user = userEvent.setup();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Storage blocked');
  });
  render(<RouteCardExport route={route} />);
  await user.click(screen.getByRole('radio', { name: 'Lake blue' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Export settings could not be saved');
  await user.click(screen.getByRole('button', { name: 'Create preview' }));
  await screen.findByRole('img');
  expect(screen.getByRole('button', { name: 'Download PNG' })).toBeEnabled();
});
