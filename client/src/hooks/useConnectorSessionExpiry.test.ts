import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useConnectorSessionExpiry } from './useConnectorSessionExpiry';

afterEach(() => vi.useRealTimers());

it('checks an enabled session at expiry and cancels the timer when disabled', async () => {
  vi.useFakeTimers();
  const onExpire = vi.fn();
  const { rerender, unmount } = renderHook(
    ({ enabled, expiresAt }) => useConnectorSessionExpiry(enabled, true, expiresAt, onExpire),
    { initialProps: { enabled: true, expiresAt: Date.now() + 1000 } },
  );
  await act(async () => vi.advanceTimersByTimeAsync(999));
  expect(onExpire).not.toHaveBeenCalled();
  rerender({ enabled: false, expiresAt: Date.now() + 1000 });
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(onExpire).not.toHaveBeenCalled();
  unmount();
});

it('expires immediately when an enabled session has already reached its deadline', async () => {
  vi.useFakeTimers();
  const onExpire = vi.fn();
  renderHook(() => useConnectorSessionExpiry(true, true, Date.now(), onExpire));
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(onExpire).toHaveBeenCalledOnce();
});
