import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { optionalLazy } from './OptionalPanel';
import type { ComponentType } from 'react';
it('portals a screen loader without adding a flow element to the mounted editor', async () => {
  let finish!: (value: { default: ComponentType<{ onClose: () => void }> }) => void;
  const loader = () =>
    new Promise<{ default: ComponentType<{ onClose: () => void }> }>((resolve) => {
      finish = resolve;
    });
  const Panel = optionalLazy<{ onClose: () => void }>(loader, 'screen');
  const onClose = vi.fn();
  const { container } = render(
    <div data-testid="editor">
      <div data-testid="canvas" />
      <Panel onClose={onClose} />
    </div>,
  );
  expect(await screen.findByTestId('panel-loader')).toBeInTheDocument();
  expect(container.querySelector('.panel-loading-overlay')).toBeNull();
  expect(document.querySelector('.global-map-loader')).toBeInTheDocument();
  expect(document.querySelector('.map-loading-route')).toBeInTheDocument();
  expect(screen.getByTestId('global-map-loader')).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Back to map' }));
  expect(onClose).toHaveBeenCalledOnce();
  finish({ default: () => <p>Library ready</p> });
  expect(await screen.findByText('Library ready')).toBeInTheDocument();
});
afterEach(cleanup);
it('loads route statistics only when mounted and forwards updated props', async () => {
  const loader = vi.fn().mockResolvedValue({
    default: ({ distance }: { distance: number }) => <p>Distance: {distance}</p>,
  });
  const Statistics = optionalLazy<{ distance: number }>(loader);
  const { rerender } = render(<div>Empty planner</div>);
  expect(loader).not.toHaveBeenCalled();
  expect(screen.queryByTestId('panel-loader')).not.toBeInTheDocument();

  rerender(<Statistics distance={10} />);
  expect(await screen.findByText('Distance: 10')).toBeInTheDocument();
  expect(loader).toHaveBeenCalledOnce();
  expect(screen.queryByTestId('panel-loader')).not.toBeInTheDocument();

  rerender(<Statistics distance={20} />);
  expect(screen.getByText('Distance: 20')).toBeInTheDocument();
  expect(loader).toHaveBeenCalledOnce();
});
it('keeps the surrounding UI usable and retries an optional loader after failure', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const loader = vi
    .fn()
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValue({ default: () => <p>Panel loaded</p> });
  const Panel = optionalLazy(loader);
  const action = vi.fn();
  render(
    <>
      <button onClick={action}>Editor action</button>
      <Panel />
    </>,
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('panel could not be loaded');
  fireEvent.click(screen.getByText('Editor action'));
  expect(action).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText('Retry panel'));
  expect(await screen.findByText('Panel loaded')).toBeInTheDocument();
  expect(loader).toHaveBeenCalledTimes(2);
});
it('keeps lazy dialogs modal while loading and allows them to close', async () => {
  let finish!: (value: { default: ComponentType<{ onClose: () => void }> }) => void;
  const loader = () =>
    new Promise<{ default: ComponentType<{ onClose: () => void }> }>((resolve) => {
      finish = resolve;
    });
  const Panel = optionalLazy<{ onClose: () => void }>(loader, 'dialog', 'Export route');
  const onClose = vi.fn();
  render(<Panel onClose={onClose} />);
  const dialog = await screen.findByRole('dialog', { name: 'Export route' });
  expect(dialog).toContainElement(screen.getByTestId('panel-loader'));
  fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
  expect(onClose).toHaveBeenCalledOnce();
  finish({ default: () => <p>Export ready</p> });
  expect(await screen.findByText('Export ready')).toBeInTheDocument();
});

it('shows a chat skeleton only while the open chat loads', async () => {
  let finish!: (value: { default: ComponentType<{ open: boolean }> }) => void;
  const loader = vi.fn(
    () =>
      new Promise<{ default: ComponentType<{ open: boolean }> }>((resolve) => {
        finish = resolve;
      }),
  );
  const Panel = optionalLazy(loader, 'route-chat');
  const { rerender } = render(<Panel open />);
  expect(await screen.findByRole('status')).toHaveTextContent('Loading route chat…');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  rerender(<Panel open={false} />);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  rerender(<Panel open />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading route chat…');
  finish({ default: ({ open }) => open && <p>Chat ready</p> });
  expect(await screen.findByText('Chat ready')).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(loader).toHaveBeenCalledOnce();
});
