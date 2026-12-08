import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { newBike } from '../domain/bike';
import { BikeEditorDialog } from './BikeEditorDialog';

describe('BikeEditorDialog', () => {
  it('keeps older maintenance collapsed and opens a new entry', async () => {
    const user = userEvent.setup();
    const bike = {
      ...newBike({ name: 'Road fast', type: 'road' }),
      maintenance: [
        { id: 'old', date: '2026-01-02', kind: 'chain' as const, note: 'Waxed chain' },
        { id: 'new', date: '2026-06-01', kind: 'brakes' as const, note: 'New pads' },
      ],
    };
    render(<BikeEditorDialog bike={bike} onClose={vi.fn()} onSave={vi.fn()} />);

    expect(screen.getByRole('button', { name: /Hide Brake service from/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const older = screen.getByRole('button', { name: /Show Chain service from/ });
    expect(older).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByLabelText('Service date')).toHaveLength(1);

    await user.click(older);
    expect(older).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByLabelText('Service date')).toHaveLength(2);
    expect(screen.getByDisplayValue('Waxed chain')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add maintenance entry' }));
    const summaries = screen.getAllByRole('button', { expanded: true });
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toHaveAccessibleName(/Hide General service from/);
  });
});
