import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RoutingStatusNotice } from './RoutingStatusNotice';

afterEach(() => {
  cleanup();
});

it('presents routing status separately from request diagnostics and setup action', () => {
  render(
    <RoutingStatusNotice
      state="unavailable"
      diagnostics={{
        requestId: '51e1ff08-25f6-41dc-9934-548ed9325899',
        status: 200,
        outcome: 'unavailable',
      }}
      checking={false}
      onSetup={vi.fn()}
      onCheck={vi.fn()}
    />,
  );

  expect(screen.getByRole('status')).toHaveAttribute('data-state', 'unavailable');
  expect(screen.getByText('Automatic routing status unavailable')).toBeVisible();
  expect(
    screen.getByText(
      'Check your connection and try again. Manual planning, GPX and saved routes remain available.',
    ),
  ).toBeVisible();
  expect(screen.getByText('51e1ff08-25f6-41dc-9934-548ed9325899')).toBeVisible();
  expect(screen.getByText('HTTP 200')).toBeVisible();
  const action = screen.getByRole('button', { name: 'Check again' });
  expect(action).toBeVisible();
  expect(action.closest('.configuration-note__actions')).toBeInTheDocument();
  expect(action.closest('.configuration-note__main')).toBeNull();
});
