import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newBike } from '../domain/bike';
import { resetPreferences } from '../domain/preferences';
import { Garage } from './Garage';

const listBikes = vi.fn();

vi.mock('../domain/storage', () => ({
  listBikes: (...args: unknown[]) => listBikes(...args),
  saveBike: vi.fn(),
  deleteBike: vi.fn(),
}));

describe('Garage', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    listBikes.mockReset();
    resetPreferences();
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

  it('shows the latest maintenance instead of only the entry count', async () => {
    listBikes.mockResolvedValue([
      {
        ...newBike({ name: 'Road fast', type: 'road' }),
        maintenance: [
          { id: 'old', date: '2026-01-02', kind: 'chain' as const, note: '' },
          { id: 'new', date: '2026-06-01', kind: 'brakes' as const, note: '' },
        ],
      },
    ]);
    render(<Garage onClose={vi.fn()} online />);
    expect(await screen.findByText(/Brake service/)).toBeInTheDocument();
    expect(screen.queryByText('2 maintenance entries')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit bike' })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'More actions for Road fast' }));
    expect(await screen.findByRole('menuitem', { name: 'Edit bike' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete bike' })).toBeInTheDocument();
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

  it('marks one bike as the default for new routes', async () => {
    const road = { ...newBike({ name: 'Road fast', type: 'road' }), favorite: false };
    listBikes.mockResolvedValue([road]);
    render(<Garage onClose={vi.fn()} online />);
    const choose = await screen.findByRole('button', { name: 'Use Road fast for new routes' });
    expect(choose).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(choose);
    expect(
      screen.getByRole('button', { name: 'Stop using Road fast for new routes' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Default for new routes')).toBeInTheDocument();
    expect(screen.getByText('New cycling routes start with Road fast.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Stop using Road fast for new routes' }));
    expect(screen.queryByText('Default for new routes')).not.toBeInTheDocument();
  });

  it('opens a resizable garage chat beside the bike list', async () => {
    listBikes.mockResolvedValue([newBike({ name: 'Road fast', type: 'road' })]);
    render(
      <Garage
        onClose={vi.fn()}
        online
        connection={{ provider: 'openai', model: 'gpt-6-luna', key: 'test-key' }}
      />,
    );
    await screen.findByText('Road fast');
    fireEvent.click(screen.getAllByRole('button', { name: 'Garage chat' })[0]);
    const resize = screen.getByRole('separator', { name: 'Resize route chat' });
    expect(resize).toHaveAttribute('aria-controls', 'ai-garage-chat');
    expect(resize.parentElement).toHaveClass('garage-screen-body', 'garage-chat-open');
    expect(resize.closest('.garage-screen')).toHaveStyle({ '--route-chat-extra-width': '0px' });
  });

  it('lets the garage chat switch between all bikes and one bike', async () => {
    listBikes.mockResolvedValue([
      newBike({ name: 'Road fast', type: 'road' }),
      newBike({ name: 'Trail buddy', type: 'mountain' }),
    ]);
    const view = render(
      <Garage
        onClose={vi.fn()}
        online
        connection={{ provider: 'openai', model: 'gpt-6-luna', key: 'test-key' }}
      />,
    );
    const garage = within(view.container);
    await garage.findByRole('button', { name: 'Add bike' });
    fireEvent.click(garage.getAllByRole('button', { name: 'Garage chat' })[0]);
    expect(garage.getAllByText(/selected garage bikes/).length).toBeGreaterThan(0);
    expect(garage.queryByRole('button', { name: 'Pinned conditions' })).not.toBeInTheDocument();
    expect(garage.queryByText(/pinned conditions/i)).not.toBeInTheDocument();
    const context = garage.getByText('Garage context').closest('details');
    expect(context).not.toHaveAttribute('open');
    await userEvent.setup().click(garage.getByText('Garage context'));
    expect(context).toHaveAttribute('open');
    const choices = garage.getByRole('group', {
      name: 'Choose which bike is included with each message.',
    });
    expect(within(choices).getByRole('button', { name: 'All bikes' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(within(choices).getByRole('button', { name: /Trail buddy/ }));
    expect(within(choices).getByRole('button', { name: /Trail buddy/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(choices).getByRole('button', { name: 'All bikes' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});
