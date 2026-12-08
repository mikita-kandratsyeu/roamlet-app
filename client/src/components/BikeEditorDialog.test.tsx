import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newBike } from '../domain/bike';
import { BikeEditorDialog } from './BikeEditorDialog';

describe('BikeEditorDialog', () => {
  afterEach(() => {
    cleanup();
  });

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

  it('asks for a name instead of saving the bike type', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<BikeEditorDialog onClose={vi.fn()} onSave={onSave} />);
    await user.click(screen.getByRole('button', { name: 'Save bike' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a bike name.');
    expect(screen.getByLabelText('Bike name')).toHaveAttribute('aria-invalid', 'true');
  });
});
