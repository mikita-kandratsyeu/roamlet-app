import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import i18n from '../i18n';
import { RouteStopList } from './RouteStopList';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function stops(count: number) {
  return (
    <ol aria-label="Route stops">
      {Array.from({ length: count }, (_, index) => (
        <li key={index} data-stop-id={`stop-${index}`}>
          Stop {index + 1}
        </li>
      ))}
    </ol>
  );
}

function list(
  count: number,
  props: Partial<{
    directSections: number;
    revealToken: number;
    revealStopId: string | null;
    forceOpen: boolean;
  }> = {},
) {
  return (
    <RouteStopList count={count} startName="Alpha" finishName="Omega" {...props}>
      {stops(count)}
    </RouteStopList>
  );
}

it('keeps ten stops as a plain timeline', () => {
  render(list(10));
  expect(screen.queryByRole('button', { name: /stops/ })).not.toBeInTheDocument();
  expect(screen.getByRole('list', { name: 'Route stops' }).children).toHaveLength(10);
});

it('stays open when editing grows the list past ten stops', () => {
  const view = render(list(10));
  view.rerender(list(11));
  expect(screen.getByRole('button', { name: /11 stops/ })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('list', { name: 'Route stops' }).children).toHaveLength(11);
  expect(screen.getByRole('button', { name: /11 stops/ })).toHaveTextContent('Alpha → Omega');
});

it('starts a long list collapsed and remembers that choice across the threshold', async () => {
  await i18n.changeLanguage('en');
  const view = render(list(11, { directSections: 3 }));
  const summary = () => screen.getByRole('button', { name: /11 stops/ });
  expect(summary()).toHaveAttribute('aria-expanded', 'false');
  expect(summary()).toHaveTextContent('3 direct sections');
  expect(screen.queryByRole('list', { name: 'Route stops' })).not.toBeInTheDocument();
  fireEvent.click(summary());
  expect(screen.getByRole('list', { name: 'Route stops' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /11 stops/ }));
  expect(screen.queryByRole('list', { name: 'Route stops' })).not.toBeInTheDocument();
  view.rerender(list(8));
  expect(screen.queryByRole('button', { name: /stops/ })).not.toBeInTheDocument();
  expect(screen.getByRole('list', { name: 'Route stops' }).children).toHaveLength(8);
  view.rerender(list(12));
  expect(screen.getByRole('button', { name: /12 stops/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(screen.queryByRole('list', { name: 'Route stops' })).not.toBeInTheDocument();
});

it('opens a collapsed list for map selection and stop replacement', () => {
  const scroll = vi.fn();
  const original = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scroll;
  try {
    const view = render(list(11));
    expect(screen.queryByRole('list', { name: 'Route stops' })).not.toBeInTheDocument();
    view.rerender(list(11, { forceOpen: true }));
    expect(screen.getByRole('list', { name: 'Route stops' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /11 stops/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    view.rerender(list(11));
    expect(screen.queryByRole('list', { name: 'Route stops' })).not.toBeInTheDocument();
    view.rerender(list(11, { revealToken: 1, revealStopId: 'stop-4' }));
    const revealed = screen.getByText('Stop 5').closest('li');
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' });
    expect(scroll.mock.instances).toContain(revealed);
    expect(screen.getByRole('button', { name: /11 stops/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  } finally {
    HTMLElement.prototype.scrollIntoView = original;
  }
});

it('keeps a collapsed summary collapsed when the language changes', async () => {
  await i18n.changeLanguage('en');
  render(list(11));
  await i18n.changeLanguage('ru');
  expect(screen.getByRole('button', { name: /Точек: 11/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(screen.queryByRole('list', { name: 'Route stops' })).not.toBeInTheDocument();
  await i18n.changeLanguage('en');
});
