import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RoutingStatusNotice } from './RoutingStatusNotice';

afterEach(() => {
  cleanup();
});

it('presents routing status separately from request diagnostics and setup action', () => {
  render(
    <RoutingStatusNotice
      state="configured"
      diagnostics={{
        requestId: '51e1ff08-25f6-41dc-9934-548ed9325899',
        status: 200,
        outcome: 'available',
      }}
      checking={false}
      onSetup={vi.fn()}
      onCheck={vi.fn()}
    />,
  );

  expect(screen.getByRole('status')).toHaveAttribute('data-state', 'configured');
  expect(screen.getByText('Automatic routing is configured')).toBeVisible();
  expect(screen.getByText('Provider availability is checked when you calculate a route.'));
  expect(screen.getByText('51e1ff08-25f6-41dc-9934-548ed9325899')).toBeVisible();
  expect(screen.getByText('HTTP 200')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Check again' })).toBeVisible();
});
