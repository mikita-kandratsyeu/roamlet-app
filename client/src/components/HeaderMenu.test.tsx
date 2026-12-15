import { fireEvent, render, screen, cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HeaderMenu } from './HeaderMenu';
import { Toaster } from './ui/sonner';
import userEvent from '@testing-library/user-event';
import { LOOK_STORAGE_KEY, ThemeProvider, THEME_STORAGE_KEY } from '../theme';
import { useRef, useState, type ComponentProps } from 'react';
import { Dialog } from './Dialog';
import { savePreferences, loadPreferences, PREFERENCES_KEY } from '../domain/preferences';
import { newBike } from '../domain/bike';
import { deleteBike, deleteRoute, saveBike, saveRoute } from '../domain/storage';

beforeEach(() => {
  render(<Toaster />);
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(
  pwaInstalled = false,
  connectionStatus?: ComponentProps<typeof HeaderMenu>['connectionStatus'],
  pwaInstallAvailable = false,
  updateAvailable = false,
) {
  const actions = {
    onNewRoute: vi.fn(),
    onLibrary: vi.fn(),
    onGarage: vi.fn(),
    onHelp: vi.fn(),
    onConnections: vi.fn(),
    onPwa: vi.fn(),
  };
  render(
    <ThemeProvider>
      <HeaderMenu
        {...actions}
        pwaInstalled={pwaInstalled}
        pwaInstallAvailable={pwaInstallAvailable}
        updateAvailable={updateAvailable}
        connectionStatus={connectionStatus}
      />
    </ThemeProvider>,
  );
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: /^Menu/ });
  return {
    user,
    actions,
    trigger,
    async openSettings() {
      await user.click(trigger);
      await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    },
  };
}

it('shows a badge only for a confirmed positive connection count', async () => {
  let finishCheck = () => {};
  const deferCheck = () =>
    new Promise<void>((resolve) => {
      finishCheck = resolve;
    });
  let pendingCheck = deferCheck();
  let githubConnected = true;
  let driveConnected = true;
  let calendarUnavailable = false;
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input), window.location.origin);
    expect(url.searchParams.get('action')).toBe('session');
    if (url.pathname === '/api/github') {
      await pendingCheck;
      return Response.json({ available: true, connected: githubConnected });
    }
    if (url.pathname === '/api/google-drive' && driveConnected)
      return Response.json({
        available: true,
        connected: true,
        accountId: 'test-account',
        email: 'test@example.test',
      });
    if (url.pathname === '/api/google-calendar' && calendarUnavailable)
      return Response.json({}, { status: 503 });
    return Response.json({ available: true, connected: false });
  });

  vi.stubGlobal('fetch', fetcher);
  const { user, trigger } = setup(false, { online: true, assistantConnected: false });
  const menuItem = () => screen.getByRole('menuitem', { name: /^Connections$/ });
  expect(fetcher).not.toHaveBeenCalled();
  await user.click(trigger);
  expect(menuItem().querySelector('[data-slot="badge"]')).toBeNull();
  expect(menuItem()).not.toHaveAccessibleDescription();
  finishCheck();
  await waitFor(() => expect(menuItem()).toHaveAccessibleDescription('Active connections: 2'));
  expect(screen.getByTitle('Active connections: 2')).toHaveTextContent('2');
  await user.keyboard('{Escape}');
  githubConnected = false;
  pendingCheck = deferCheck();
  await user.click(trigger);
  expect(menuItem().querySelector('[data-slot="badge"]')).toBeNull();
  finishCheck();
  await waitFor(() => expect(menuItem()).toHaveAccessibleDescription('Active connections: 1'));
  await user.keyboard('{Escape}');
  driveConnected = false;
  await user.click(trigger);
  await waitFor(() => expect(menuItem().querySelector('[data-slot="badge"]')).toBeNull());
  await user.keyboard('{Escape}');
  calendarUnavailable = true;
  await user.click(trigger);
  await waitFor(() =>
    expect(menuItem()).toHaveAccessibleDescription('Active connection count unavailable'),
  );
  expect(menuItem().querySelector('[data-slot="badge"]')).toBeNull();
});

it('updates the local saved route count while open and hides it for an empty library', async () => {
  const id = 'menu-count-fixture';
  const { user, trigger } = setup();
  await user.click(trigger);
  const item = screen.getByRole('menuitem', { name: /^My routes$/ });
  expect(item.querySelector('[data-slot="badge"]')).toBeNull();
  try {
    await saveRoute({
      id,
      name: 'Local route',
      description: '',
      activity: 'hiking',
      source: 'gpx',
      waypoints: [],
      segments: [
        [
          [11, 47],
          [11.01, 47],
        ],
      ],
      stats: { distance: 800, duration: 600 },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });
    await waitFor(() => expect(item).toHaveAccessibleDescription('Saved routes: 1'));
    expect(screen.getByTitle('Saved routes: 1')).toHaveTextContent('1');
  } finally {
    await deleteRoute(id);
  }
  await waitFor(() => expect(item.querySelector('[data-slot="badge"]')).toBeNull());
});

it('updates the local garage bike count while open and hides it for an empty garage', async () => {
  const bike = newBike({ name: 'Gravel rig', type: 'gravel', speedKmh: 23 });
  const { user, trigger } = setup();
  await user.click(trigger);
  const item = screen.getByRole('menuitem', { name: /^Garage$/ });
  expect(item.querySelector('[data-slot="badge"]')).toBeNull();
  try {
    await saveBike(bike);
    await waitFor(() => expect(item).toHaveAccessibleDescription('Garage bikes: 1'));
    expect(screen.getByTitle('Garage bikes: 1')).toHaveTextContent('1');
  } finally {
    await deleteBike(bike.id);
  }
  await waitFor(() => expect(item.querySelector('[data-slot="badge"]')).toBeNull());
});

it('hides the app information menu item when Roamlet is installed', async () => {
  const { user, trigger } = setup(true);
  await user.click(trigger);
  expect(screen.queryByRole('menuitem', { name: 'App on this device' })).not.toBeInTheDocument();
  expect(screen.getByRole('menuitem', { name: 'Connections' })).toBeVisible();
  expect(trigger).toHaveAccessibleName('Menu');
  expect(trigger.querySelector('.header-menu-update')).toBeNull();
});

it('keeps a waiting update visible in the installed app without a reload action', async () => {
  const { user, trigger, actions } = setup(true, undefined, false, true);
  expect(trigger).toHaveAccessibleName('Menu, update ready');
  expect(trigger.querySelector('.header-menu-update')).not.toBeNull();
  await user.click(trigger);
  expect(screen.queryByRole('menuitem', { name: 'App on this device' })).not.toBeInTheDocument();
  const item = screen.getByRole('menuitem', { name: 'Update' });
  expect(item).toHaveAccessibleDescription(/not while you are editing/);
  expect(screen.queryByRole('button', { name: /reload|update now/i })).not.toBeInTheDocument();
  await user.click(item);
  expect(actions.onPwa).toHaveBeenCalledOnce();
});

it('offers installation when the browser provides a prompt', async () => {
  const { user, trigger, actions } = setup(false, undefined, true);
  await user.click(trigger);
  expect(screen.queryByRole('menuitem', { name: 'App on this device' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('menuitem', { name: 'Install app' }));
  expect(actions.onPwa).toHaveBeenCalledOnce();
});

it('groups the direct route action and menu trigger, and focuses the first menu action', async () => {
  const { user, trigger } = setup();
  expect(screen.getAllByRole('button')).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'New route' })).toBeInTheDocument();
  expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  await user.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('menu')).toHaveAttribute('id', trigger.getAttribute('aria-controls'));
  expect(screen.getByRole('menuitem', { name: 'My routes' })).toHaveFocus();
  expect(screen.getByRole('menu')).toHaveAttribute('data-keyboard-navigation', 'false');
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
    'My routes',
    'Garage',
    'Connections',
    'Settings',
    'App on this device',
    'Help and data sources',
    'Terms of use',
    'Privacy policy',
  ]);
  expect(screen.getByRole('menuitem', { name: 'Terms of use' })).toHaveAttribute(
    'href',
    '/legal/terms.html#en',
  );
  expect(screen.getByRole('menuitem', { name: 'Privacy policy' })).toHaveAttribute(
    'href',
    '/legal/privacy.html#en',
  );
  expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument();
});

it('opens settings from the keyboard, applies a labeled theme and restores focus on Escape', async () => {
  const { user, trigger } = setup();
  trigger.focus();
  await user.keyboard('{ArrowDown}');
  await user.keyboard('s{Enter}');
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  const system = screen.getByRole('radio', { name: 'Follow system' });
  const dark = screen.getByRole('radio', { name: 'Dark' });
  system.focus();
  await user.keyboard('{ArrowLeft}');
  await waitFor(() => expect(dark).toHaveFocus());
  expect(system).toHaveAttribute('aria-checked', 'true');
  await user.keyboard('{Enter}');
  expect(document.documentElement).toHaveClass('dark');
  expect(dark).toHaveAttribute('aria-checked', 'true');
  await user.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
});

it('toggles visual styles exclusively without leaving settings', async () => {
  const ui = setup();
  await ui.openSettings();
  const { user } = ui;
  const newYear = screen.getByRole('button', { name: 'New Year' });
  const vice = screen.getByRole('button', { name: 'Welcome to Vice City' });
  const cobalt = screen.getByRole('button', { name: 'Cobalt' });
  expect(newYear).toHaveAttribute('aria-pressed', 'false');
  await user.click(newYear);
  expect(localStorage.getItem(LOOK_STORAGE_KEY)).toBe('newyear');
  expect(document.documentElement).toHaveAttribute('data-look', 'newyear');
  await user.click(vice);
  expect(localStorage.getItem(LOOK_STORAGE_KEY)).toBe('vice');
  expect(document.documentElement).toHaveAttribute('data-look', 'vice');
  expect(newYear).toHaveAttribute('aria-pressed', 'false');
  expect(vice).toHaveAttribute('aria-pressed', 'true');
  await user.click(cobalt);
  expect(vice).toHaveAttribute('aria-pressed', 'false');
  expect(cobalt).toHaveAttribute('aria-pressed', 'true');
  expect(localStorage.getItem(LOOK_STORAGE_KEY)).toBe('cobalt');
  expect(document.documentElement).toHaveAttribute('data-look', 'cobalt');
  await user.click(cobalt);
  expect(document.documentElement).not.toHaveAttribute('data-look');
});

it('supports arrows, wrapping, Home/End, type-ahead and Escape with focus restoration', async () => {
  const { user, trigger } = setup();
  trigger.focus();
  await user.keyboard('{ArrowUp}');
  const first = screen.getByRole('menuitem', { name: 'My routes' });
  const last = screen.getByRole('menuitem', { name: 'Privacy policy' });
  await waitFor(() => expect(last).toHaveFocus());
  expect(screen.getByRole('menu')).toHaveAttribute('data-keyboard-navigation', 'true');
  await user.keyboard('{ArrowDown}');
  await waitFor(() => expect(first).toHaveFocus());
  await user.keyboard('{ArrowUp}');
  expect(last).toHaveFocus();
  await user.keyboard('{Home}');
  expect(first).toHaveFocus();
  await user.keyboard('{End}');
  expect(last).toHaveFocus();
  await user.keyboard('m');
  expect(screen.getByRole('menuitem', { name: 'My routes' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it('closes on an outside pointer and allows toggling the trigger', async () => {
  const { user, trigger } = setup();
  await user.click(trigger);
  fireEvent.pointerDown(document.body);
  await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  await user.click(trigger);
  await user.click(trigger);
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});

it.each([false, true])(
  'Tab exits to the next page control or the direct route action (shift: %s)',
  async (backward) => {
    render(
      <ThemeProvider>
        <button>Previous page control</button>
        <HeaderMenu
          onNewRoute={vi.fn()}
          onLibrary={vi.fn()}
          onGarage={vi.fn()}
          onHelp={vi.fn()}
          onConnections={vi.fn()}
          onPwa={vi.fn()}
          pwaInstalled={false}
        />
        <button disabled>Disabled control</button>
        <button hidden>Hidden control</button>
        <div style={{ display: 'none' }}>
          <button>Invisible control</button>
        </div>
        <button tabIndex={-1}>Non-tabbable control</button>
        <input aria-label="Next page control" />
      </ThemeProvider>,
    );
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Menu' });
    const destination = backward
      ? screen.getByRole('button', { name: 'New route' })
      : screen.getByRole('textbox', { name: 'Next page control' });
    await user.click(trigger);
    expect(screen.getByRole('menuitem', { name: 'My routes' })).toHaveFocus();
    await user.tab({ shift: backward });
    expect(destination).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(destination).toHaveFocus();

    await user.click(trigger);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  },
);

it.each([
  ['My routes', 'onLibrary'],
  ['Connections', 'onConnections'],
  ['App on this device', 'onPwa'],
  ['Help and data sources', 'onHelp'],
] as const)('closes and restores focus before performing %s', async (label, action) => {
  const { user, trigger, actions } = setup();
  actions[action].mockImplementation(() => expect(trigger).toHaveFocus());
  await user.click(trigger);
  await user.click(screen.getByRole('menuitem', { name: label }));
  expect(actions[action]).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});

it('keeps new route a direct action and closes an open menu without invoking another action', async () => {
  const { user, trigger, actions } = setup();
  await user.click(trigger);
  const primary = screen.getByRole('button', { name: 'New route' });
  await user.click(primary);
  expect(primary).toHaveFocus();
  expect(actions.onNewRoute).toHaveBeenCalledTimes(1);
  expect(actions.onLibrary).not.toHaveBeenCalled();
  expect(actions.onHelp).not.toHaveBeenCalled();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});

it('switches language in place and updates the menu when returning', async () => {
  const ui = setup();
  await ui.openSettings();
  const { user, trigger } = ui;
  await user.click(screen.getByRole('radio', { name: 'Русский' }));
  expect(document.documentElement.lang).toBe('ru');
  expect(screen.getByRole('dialog', { name: 'Настройки' })).toBeVisible();
  expect(screen.getByRole('radio', { name: 'Русский' })).toHaveAttribute('aria-checked', 'true');
  await user.click(screen.getByRole('button', { name: 'Закрыть диалог' }));
  await waitFor(() => expect(trigger).toHaveFocus());
  await user.click(trigger);
  expect(screen.getByRole('menuitem', { name: 'Мои маршруты' })).toBeInTheDocument();
});

it('offers accessible light, dark and system choices, applying and persisting selection', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  try {
    const ui = setup();
    await ui.openSettings();
    const { user } = ui;
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Follow system' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(values.get(THEME_STORAGE_KEY)).toBe('dark');
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('radio', { name: 'Light' }));
    expect(document.documentElement).not.toHaveClass('dark');
    await user.click(screen.getByRole('radio', { name: 'Follow system' }));
    expect(values.get(THEME_STORAGE_KEY)).toBe('system');
  } finally {
    vi.unstubAllGlobals();
  }
});

it('does not steal focus from a dialog opened by a menu action and restores its trigger on close', async () => {
  function Navigation() {
    const [open, setOpen] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    return (
      <>
        <HeaderMenu
          onNewRoute={() => setOpen(true)}
          onLibrary={() => setOpen(true)}
          onGarage={() => setOpen(true)}
          onHelp={() => setOpen(true)}
          onConnections={() => setOpen(true)}
          onPwa={() => setOpen(true)}
          pwaInstalled={false}
        />
        {open && (
          <Dialog title="Routes" onClose={() => setOpen(false)} initialFocusRef={input}>
            <input ref={input} aria-label="Route name" />
          </Dialog>
        )}
      </>
    );
  }
  render(<Navigation />);
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: 'Menu' });
  await user.click(trigger);
  await user.click(screen.getByRole('menuitem', { name: 'My routes' }));
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Route name' })).toHaveFocus());
  await user.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('requires local confirmation before resetting settings and leaves routes and drafts intact', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  try {
    savePreferences({ targetKm: 37, theme: 'dark', panelHidden: true });
    values.set('routes', 'saved routes');
    values.set('draft', 'draft');
    const ui = setup();
    await ui.openSettings();
    const { user, trigger } = ui;
    const reset = screen.getByRole('button', { name: 'Reset all settings' });
    await user.click(reset);
    expect(screen.getByRole('dialog', { name: 'Reset all settings' })).toHaveClass('compact');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveClass('secondary');
    expect(screen.getByRole('button', { name: 'Reset all settings' })).toHaveAttribute(
      'data-variant',
      'destructive',
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus());
    const actions = screen.getByRole('button', { name: 'Cancel' }).parentElement;
    expect(actions).toHaveClass('button-row', 'dialog-actions');
    expect(screen.getByRole('button', { name: 'Reset all settings' }).parentElement).toBe(actions);
    expect(loadPreferences().targetKm).toBe(37);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(loadPreferences().targetKm).toBe(37);
    await waitFor(() => expect(reset).toHaveFocus());
    await user.click(reset);
    await user.click(screen.getByRole('button', { name: 'Reset all settings' }));
    expect(screen.queryByRole('dialog', { name: 'Reset all settings' })).not.toBeInTheDocument();
    expect(values.has(PREFERENCES_KEY)).toBe(false);
    expect(values.get('routes')).toBe('saved routes');
    expect(values.get('draft')).toBe('draft');
    expect(document.documentElement).not.toHaveClass('dark');
    expect(loadPreferences().panelHidden).toBe(false);
    await waitFor(() => expect(reset).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
  } finally {
    vi.unstubAllGlobals();
  }
});
it('notifies about unavailable preference storage and keeps reset confirmation open on failure', async () => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => {
      throw new Error('denied');
    },
    removeItem: () => {
      throw new Error('denied');
    },
  });
  try {
    const ui = setup();
    await ui.openSettings();
    const { user } = ui;
    await user.click(screen.getByRole('button', { name: 'Reset all settings' }));
    await user.click(screen.getByRole('button', { name: 'Reset all settings' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Settings could not be loaded or saved.');
  } finally {
    vi.unstubAllGlobals();
  }
});
