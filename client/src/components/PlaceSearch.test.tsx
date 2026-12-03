import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { PlaceSearch } from './PlaceSearch';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('sends only the submitted text and adds nothing until a match is selected', async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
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
    .mockResolvedValueOnce(Response.json({ matches: [] }));
  vi.stubGlobal('fetch', fetcher);
  const user = userEvent.setup();
  render(<PlaceSearch onAdd={vi.fn()} replacing />);
  const input = screen.getByRole('textbox', { name: 'Search by place name' });
  const submit = screen.getByRole('button', { name: 'Search' });
  await user.type(input, 'Old City');
  await user.click(submit);
  await user.clear(input);
  await user.type(input, 'New City');
  await user.click(submit);
  expect(await screen.findByRole('alert')).toHaveTextContent('Place search is unavailable');
  await act(async () =>
    resolveOld(Response.json({ matches: [{ label: 'Old City', coordinate: [0, 0] }] })),
  );
  expect(
    screen.queryByRole('button', { name: 'Replace stop with Old City' }),
  ).not.toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledTimes(2);
  await user.click(submit);
  expect(await screen.findByRole('status')).toHaveTextContent('No places found');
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
