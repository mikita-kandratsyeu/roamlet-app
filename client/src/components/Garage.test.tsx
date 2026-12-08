import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Garage } from './Garage';

vi.mock('../domain/storage', () => ({
  listBikes: vi.fn().mockResolvedValue([]),
  saveBike: vi.fn(),
  deleteBike: vi.fn(),
}));

describe('Garage', () => {
  it('does not show garage chat without an AI connection', async () => {
    const user = userEvent.setup();
    render(<Garage onClose={vi.fn()} online />);
    expect(await screen.findByText('No bikes in your garage yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Garage chat' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add your first bike' }));
    expect(screen.getByRole('heading', { name: 'Add bike' })).toBeInTheDocument();
  });
});