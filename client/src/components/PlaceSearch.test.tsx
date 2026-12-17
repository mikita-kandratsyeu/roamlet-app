import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { PlaceSearch } from './PlaceSearch';
import { Toaster } from './ui/sonner';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('sends only the submitted text and adds nothing until a match is selected', async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
      addressFallback: false,
      matches: [
        { label: 'Central Park, New York', coordinate: [-73.96, 40.78] },
        { label: 'Central Park, Denver', coordinate: [-104.9, 39.77] },
      ],
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  const onAdd = vi.fn();
  const user = userEvent.setup();
  render(<PlaceSearch onAdd={onAdd} replacing={false} />);
  await user.type(screen.getByRole('textbox', { name: 'Search by place name' }), 'Central Park');
  expect(fetcher).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Search' }));
  const match = await screen.findByRole('button', { name: 'Add Central Park, Denver as a stop' });
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(
    '/api/place-search',
    expect.objectContaining({
      method: 'POST',
      credentials: 'omit',
      body: '{"query":"Central Park"}',
    }),
  );
  expect(onAdd).not.toHaveBeenCalled();
  await user.click(match);
  expect(onAdd).toHaveBeenCalledExactlyOnceWith([-104.9, 39.77], 'Central Park, Denver');
  expect(screen.queryByRole('list', { name: 'Place matches' })).not.toBeInTheDocument();
});

it('ignores a superseded response and retries a provider failure explicitly', async () => {
  let resolveOld: (response: Response) => void = () => {};
  const old = new Promise<Response>((resolve) => {
    resolveOld = resolve;
  });
  const fetcher = vi
    .fn()
    .mockReturnValueOnce(old)
    .mockResolvedValueOnce(Response.json({}, { status: 502 }))
    .mockResolvedValueOnce(Response.json({ matches: [], addressFallback: false }));
  vi.stubGlobal('fetch', fetcher);
  const user = userEvent.setup();
  render(
    <>
      <PlaceSearch onAdd={vi.fn()} replacing />
      <Toaster />
    </>,
  );
  const input = screen.getByRole('textbox', { name: 'Search by place name' });
  const submit = screen.getByRole('button', { name: 'Search' });
  await user.type(input, 'Old City');
  await user.click(submit);
  await user.clear(input);
  await user.type(input, 'New City');
  await user.click(submit);
  const notice = await screen.findByText(
    'Place search is unavailable. Try again or enter coordinates.',
  );
  expect(notice.closest('[data-sonner-toast]')).toHaveAttribute('data-type', 'error');
  expect(
    within(screen.getByRole('form', { name: 'Search by place name' })).queryByRole('alert'),
  ).not.toBeInTheDocument();
  await act(async () =>
    resolveOld(
      Response.json({
        matches: [{ label: 'Old City', coordinate: [0, 0] }],
        addressFallback: false,
      }),
    ),
  );
  expect(
    screen.queryByRole('button', { name: 'Replace stop with Old City' }),
  ).not.toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledTimes(2);
  await user.click(submit);
  const empty = await screen.findByText(/No places found/);
  expect(empty.closest('[data-sonner-toast]')).toHaveAttribute('data-type', 'info');
  expect(
    within(screen.getByRole('form', { name: 'Search by place name' })).queryByText(
      /No places found/,
    ),
  ).not.toBeInTheDocument();
  expect(input).toHaveValue('New City');
});

it('warns when a numbered search only found broader fallback places', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        matches: [{ label: 'North Harbor, Testland', coordinate: [0.12, 0.34] }],
        addressFallback: true,
      }),
    ),
  );
  const user = userEvent.setup();
  render(<PlaceSearch onAdd={vi.fn()} replacing={false} />);
  await user.type(
    screen.getByRole('textbox', { name: 'Search by place name' }),
    '4 Example Square, North Harbor',
  );
  await user.click(screen.getByRole('button', { name: 'Search' }));

  expect(
    await screen.findByText('No exact address found. Showing broader place results.'),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Add North Harbor, Testland as a stop' }),
  ).toBeVisible();
});

it('notifies invalid input through Sonner and clears the query without sending it', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const user = userEvent.setup();
  render(
    <>
      <PlaceSearch onAdd={vi.fn()} replacing={false} />
      <Toaster />
    </>,
  );
  const input = screen.getByRole('textbox', { name: 'Search by place name' });
  await user.type(input, '1{Enter}');
  const toast = await screen.findByText(/Enter a place name with at least two characters/);
  expect(toast.closest('[data-sonner-toast]')).toHaveAttribute('data-type', 'error');
  expect(input).toHaveFocus();
  expect(input).toHaveAttribute('aria-invalid', 'true');
  await user.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(input).toHaveValue('');
  expect(input).toHaveFocus();
  expect(input).toHaveAttribute('aria-invalid', 'false');
  expect(fetcher).not.toHaveBeenCalled();
});

it('aborts the submitted search when the panel becomes unavailable', async () => {
  const fetcher = vi.fn<typeof fetch>(() => new Promise<Response>(() => {}));
  vi.stubGlobal('fetch', fetcher);
  const user = userEvent.setup();
  const { unmount } = render(<PlaceSearch onAdd={vi.fn()} replacing={false} />);
  await user.type(
    screen.getByRole('textbox', { name: 'Search by place name' }),
    'Central Park{Enter}',
  );
  const signal = fetcher.mock.calls[0][1]?.signal;
  expect(signal?.aborted).toBe(false);
  unmount();
  expect(signal?.aborted).toBe(true);
});
