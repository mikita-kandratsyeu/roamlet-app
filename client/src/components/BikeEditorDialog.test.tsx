import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newBike } from '../domain/bike';
import { BikeEditorDialog } from './BikeEditorDialog';
import { Toaster } from './ui/sonner';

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

  it('uses the in-app calendar to change a maintenance date', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    const bike = {
      ...newBike({ name: 'Road fast', type: 'road' }),
      maintenance: [{ id: 'service', date: '2026-06-01', kind: 'chain' as const, note: '' }],
    };
    render(<BikeEditorDialog bike={bike} onClose={vi.fn()} onSave={onSave} />);

    await user.click(screen.getByLabelText('Service date'));
    const calendar = await screen.findByRole('grid');
    await user.click(within(calendar).getByRole('button', { name: 'Wednesday, June 3rd, 2026' }));
    await user.click(screen.getByRole('button', { name: 'Save bike' }));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        maintenance: [expect.objectContaining({ id: 'service', date: '2026-06-03' })],
      }),
    );
  });

  it('reports save failures only through Sonner', async () => {
    const user = userEvent.setup();
    const message = 'Bike storage unavailable.';
    render(
      <>
        <Toaster />
        <BikeEditorDialog
          bike={newBike({ name: 'Road fast', type: 'road' })}
          onClose={vi.fn()}
          onSave={vi.fn().mockRejectedValue(new Error(message))}
        />
      </>,
    );

    await user.click(screen.getByRole('button', { name: 'Save bike' }));

    const notification = await screen.findByText(message);
    expect(notification.closest('[data-sonner-toast]')).not.toBeNull();
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks for a name instead of saving the bike type', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(
      <>
        <Toaster />
        <BikeEditorDialog onClose={vi.fn()} onSave={onSave} />
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'Save bike' }));
    expect(onSave).not.toHaveBeenCalled();
    const notification = await screen.findByText('Enter a bike name.');
    expect(notification.closest('[data-sonner-toast]')).not.toBeNull();
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Bike name')).toHaveAttribute('aria-invalid', 'true');
  });
});
