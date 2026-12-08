import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newBike } from '../domain/bike';
import { Garage } from './Garage';

const listBikes = vi.fn();

vi.mock('../domain/storage', () => ({
  listBikes: (...args: unknown[]) => listBikes(...args),
  saveBike: vi.fn(),
  deleteBike: vi.fn(),
}));

describe('Garage', () => {
  beforeEach(() => {
    listBikes.mockReset();
  });

  it('does not show garage chat without an AI connection', async () => {
    listBikes.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<Garage onClose={vi.fn()} online />);
    expect(await screen.findByText('No bikes in your garage yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Garage chat' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add your first bike' }));
    expect(screen.getByRole('heading', { name: 'Add bike' })).toBeInTheDocument();
  });

  it('filters bikes by search and favorites', async () => {
    listBikes.mockResolvedValue([
      { ...newBike({ name: 'Road fast', type: 'road' }), favorite: true },
      { ...newBike({ name: 'Trail buddy', type: 'mountain' }), favorite: false },
    ]);
    render(<Garage onClose={vi.fn()} online />);
    await screen.findByText('Road fast');
    const search = screen.getByLabelText('Search garage bikes');
    expect(search).not.toBeDisabled();
    fireEvent.change(search, { target: { value: 'trail' } });
    expect(screen.getByText('Trail buddy')).toBeInTheDocument();
    expect(screen.queryByText('Road fast')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Favorites only' }));
    expect(screen.getByText('No bikes match your search.')).toBeInTheDocument();
  });
});