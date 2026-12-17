import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Waypoint } from '../domain/types';
import { useAiRouteChat } from './useAiRouteChat';

const connection = { provider: 'deepseek', model: 'deepseek-flash', key: 'synthetic' } as const;
const points: Waypoint[] = [
  { id: 'one', name: 'Start', coordinate: [11, 47] },
  { id: 'two', name: 'Finish', coordinate: [12, 48] },
];
const place = { name: 'North Harbor' };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockClarification() {
  const fetcher = vi
    .fn()
    .mockImplementationOnce(async () =>
      Response.json({
        answer: { text: 'Where should I place the stop?', target: null, pendingPlace: place },
      }),
    )
    .mockImplementation(async () =>
      Response.json({ answer: { text: 'Specify the place.', target: null } }),
    );
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

function renderChat(stops = points) {
  return renderHook(({ stops }) => useAiRouteChat(connection, null, undefined, 'ru', true, stops), {
    initialProps: { stops },
  });
}

it('uses the pending name for a short placement reply without another model or search request', async () => {
  const fetcher = mockClarification();
  const { result } = renderChat();
  act(() => result.current.send('Add North Harbor.'));
  await waitFor(() => expect(result.current.turns[0]?.answer.pendingPlace).toEqual(place));
  expect(result.current.turns[0]?.namedPlan).toBeUndefined();

  act(() => result.current.send('after stop 9'));
  expect(result.current.turns[1]?.answer.pendingPlace).toEqual(place);
  expect(result.current.turns[1]?.namedPlan).toBeUndefined();

  act(() => result.current.send('Add it last.'));
  expect(result.current.turns[2]?.namedPlan).toEqual({
    ids: ['P1', 'P2', 'L1'],
    places: [place],
    coordinates: [],
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('inserts a pending place after the second stop without moving the others', async () => {
  const fetcher = mockClarification();
  const { result } = renderChat([...points, { id: 'three', name: 'Other', coordinate: [13, 49] }]);
  act(() => result.current.send('Add North Harbor.'));
  await waitFor(() => expect(result.current.turns[0]?.answer.pendingPlace).toEqual(place));

  act(() => result.current.send('After stop 2.'));
  expect(result.current.turns[1]?.namedPlan).toEqual({
    ids: ['P1', 'P2', 'L1', 'P3'],
    places: [place],
    coordinates: [],
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('does not reuse a pending edit after the route changes', async () => {
  const fetcher = mockClarification();
  const { result, rerender } = renderChat();
  act(() => result.current.send('Add North Harbor.'));
  await waitFor(() => expect(result.current.turns[0]?.answer.pendingPlace).toEqual(place));

  rerender({ stops: [...points].reverse() });
  expect(result.current.stale).toBe(true);
  act(() => result.current.send('last'));
  expect(fetcher).toHaveBeenCalledTimes(1);
  act(() => result.current.continueWithRoute());
  act(() => result.current.send('last'));
  await waitFor(() => expect(result.current.turns).toHaveLength(2));
  expect(result.current.turns[1]?.namedPlan).toBeUndefined();
  expect(JSON.parse(fetcher.mock.calls[1][1].body).messages).toEqual([
    { role: 'user', content: 'last' },
  ]);
});
