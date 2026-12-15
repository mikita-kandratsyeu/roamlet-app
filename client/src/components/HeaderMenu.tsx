import { useCallback, useEffect, useId, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpRight,
  Menu,
  Check,
  CircleHelp,
  Library,
  Warehouse,
  Monitor,
  Moon,
  Orbit,
  Plus,
  TriangleAlert,
  Sun,
  Plug,
  Download,
  FileText,
  BotMessageSquare,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group';
import { useActiveConnectionCount } from '../hooks/useActiveConnectionCount';
import { useGarageBikeCount } from '../hooks/useGarageBikeCount';
import { useSavedRouteCount } from '../hooks/useSavedRouteCount';
import { formatNumber } from '../i18n';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { isTheme, useTheme } from '../theme';
import { NewYearMark } from './NewYearMark';
import { ViceMark } from './ViceMark';
import { Dialog } from './Dialog';
import { Notification } from './Notification';
import { loadPreferences, resetPreferences, PREFERENCES_ERROR_EVENT } from '../domain/preferences';
import { LEGAL_DOCUMENTS, legalDocumentHref } from '../domain/disclaimer';

const legalIcons = { 'Terms of use': FileText, 'Privacy policy': ShieldCheck };

interface Props {
  onNewRoute: () => void;
  onLibrary: () => void;
  onGarage: () => void;
  onHelp: () => void;
  onConnections: () => void;
  onPwa: () => void;
  pwaInstalled: boolean;
  pwaInstallAvailable?: boolean;
  updateAvailable?: boolean;
  connectionStatus?: { online: boolean; assistantConnected: boolean };
  routeChat?: { open: boolean; onToggle: () => void; trigger: RefObject<HTMLButtonElement | null> };
}

export function HeaderMenu({
  onNewRoute,
  onLibrary,
  onGarage,
  onHelp,
  onConnections,
  onPwa,
  pwaInstalled,
  pwaInstallAvailable,
  updateAvailable = false,
  connectionStatus,
  routeChat,
}: Props) {
  const { t, i18n } = useTranslation();
  const { theme, look, setTheme, setLook } = useTheme();
  const [open, setOpen] = useState(false);
  const savedRoutes = useSavedRouteCount(open);
  const garageBikes = useGarageBikeCount(open);
  const savedRoutesId = useId();
  const garageBikesId = useId();
  const routesCount =
    savedRoutes.status === 'ready' && savedRoutes.count > 0
      ? formatNumber(savedRoutes.count)
      : null;
  const routesCountLabel =
    routesCount !== null
      ? t('Saved routes: {{total}}', { total: routesCount })
      : savedRoutes.status === 'unavailable'
        ? t('Saved route count unavailable')
        : null;
  const bikesCount =
    garageBikes.status === 'ready' && garageBikes.count > 0
      ? formatNumber(garageBikes.count)
      : null;
  const bikesCountLabel =
    bikesCount !== null
      ? t('Garage bikes: {{total}}', { total: bikesCount })
      : garageBikes.status === 'unavailable'
        ? t('Garage bike count unavailable')
        : null;
  const connectionCount = useActiveConnectionCount(open && connectionStatus?.online === true);
  const countId = useId();
  const updateId = useId();
  const activeConnections =
    connectionCount.status === 'ready'
      ? connectionCount.count + Number(Boolean(connectionStatus?.assistantConnected))
      : null;
  const count =
    activeConnections !== null && activeConnections > 0 ? formatNumber(activeConnections) : null;
  const countLabel =
    count !== null
      ? t('Active connections: {{total}}', { total: count })
      : connectionStatus && connectionCount.status === 'unavailable'
        ? t('Active connection count unavailable')
        : null;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [preferencesError, setPreferencesError] = useState(false);
  const resetTrigger = useRef<HTMLButtonElement>(null);
  const cancelReset = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const failed = () => setPreferencesError(true);
    window.addEventListener(PREFERENCES_ERROR_EVENT, failed);
    loadPreferences();
    return () => {
      window.removeEventListener(PREFERENCES_ERROR_EVENT, failed);
    };
  }, []);
  const [keyboardNavigation, setKeyboardNavigation] = useState(false);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 700px)');
    if (!media) return;
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const initialFocus = useRef<'first' | 'last'>('first');
  const closedWithTab = useRef(false);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attachPanel = useCallback((node: HTMLDivElement | null) => {
    panel.current = node;
    clearTimeout(focusTimer.current);
    if (node) {
      // Radix first runs its own focus scope; preserve pointer-open and ArrowUp entry afterward.
      focusTimer.current = setTimeout(() => {
        const items = node.querySelectorAll<HTMLElement>('[role^="menuitem"]');
        items[initialFocus.current === 'last' ? items.length - 1 : 0]?.focus();
      }, 0);
    }
  }, []);

  function activate(action: () => void) {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
    action();
  }

  function exitWithTab(backward: boolean) {
    closedWithTab.current = true;
    clearTimeout(focusTimer.current);
    setOpen(false);
    const tabbable = Array.from(
      document.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, a[href], area[href], iframe, object, embed, [tabindex], [contenteditable="true"]',
      ),
    )
      .filter((element) => {
        if (
          element.tabIndex < 0 ||
          element.matches(':disabled') ||
          element.closest('[hidden], [inert], [aria-hidden="true"]') ||
          panel.current?.contains(element)
        )
          return false;
        for (
          let ancestor: HTMLElement | null = element;
          ancestor;
          ancestor = ancestor.parentElement
        ) {
          const style = getComputedStyle(ancestor);
          if (
            style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.visibility === 'collapse'
          )
            return false;
        }
        return true;
      })
      .sort((left, right) => (left.tabIndex || Infinity) - (right.tabIndex || Infinity));
    const index = tabbable.indexOf(trigger.current!);
    const next = tabbable[index + (backward ? -1 : 1)];
    if (next) next.focus({ preventScroll: true });
    else trigger.current?.blur();
  }

  return (
    <div className="header-menu">
      <Button
        variant="ghost"
        className="header-menu-action"
        aria-label={t('New route')}
        onClick={(event) => {
          setOpen(false);
          event.currentTarget.focus();
          onNewRoute();
        }}
      >
        <Plus size={19} aria-hidden="true" />
        <span className="header-action-label-full">{t('New route')}</span>
        <span className="header-action-label-short" aria-hidden="true">
          {t('Route')}
        </span>
      </Button>
      {routeChat && (
        <Button
          ref={routeChat.trigger}
          variant="ghost"
          className="header-menu-trigger header-chat-trigger"
          aria-label={t('Route chat')}
          title={t('Route chat')}
          aria-expanded={routeChat.open}
          aria-controls="ai-route-chat"
          onClick={() => {
            setOpen(false);
            routeChat.onToggle();
          }}
        >
          <BotMessageSquare size={19} aria-hidden="true" />
          <span>{t('Route chat')}</span>
        </Button>
      )}
      <DropdownMenu
        open={open}
        onOpenChange={(value) => {
          if (value) closedWithTab.current = false;
          setOpen(value);
        }}
        modal={false}
      >
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            variant="ghost"
            className="header-menu-trigger"
            aria-label={t(updateAvailable ? 'Menu, update ready' : 'Menu')}
            onPointerDown={() => {
              setKeyboardNavigation(false);
              initialFocus.current = 'first';
            }}
            onKeyDown={(event) => {
              setKeyboardNavigation(true);
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                initialFocus.current = 'last';
                closedWithTab.current = false;
                setOpen(true);
              } else initialFocus.current = 'first';
            }}
          >
            <Menu size={19} aria-hidden="true" />
            {updateAvailable && <span className="header-menu-update" aria-hidden="true" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          ref={attachPanel}
          align="end"
          sideOffset={22}
          loop
          className="header-menu-panel"
          data-keyboard-navigation={keyboardNavigation}
          style={{ position: 'relative', top: 'auto', right: 'auto' }}
          aria-label={t('Main navigation')}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (closedWithTab.current) return;
            if (
              document.activeElement === document.body ||
              panel.current?.contains(document.activeElement)
            ) {
              trigger.current?.focus({ preventScroll: true });
            }
          }}
          onKeyDown={(event) => {
            setKeyboardNavigation(true);
            if (event.key === 'Tab') {
              event.preventDefault();
              exitWithTab(event.shiftKey);
            }
          }}
        >
          {compact && (
            <DropdownMenuItem
              className="header-menu-item mobile-new-route"
              onSelect={() => activate(onNewRoute)}
            >
              <Plus size={18} aria-hidden="true" />
              <span>{t('New route')}</span>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            className="header-menu-item"
            aria-describedby={routesCountLabel ? savedRoutesId : undefined}
            onSelect={() => activate(onLibrary)}
          >
            <Library size={18} aria-hidden="true" />
            <span>{t('My routes')}</span>
            {routesCountLabel && (
              <>
                <Badge
                  className="header-menu-count"
                  variant="secondary"
                  aria-hidden="true"
                  title={routesCountLabel}
                >
                  {routesCount ?? '—'}
                </Badge>
                <span hidden id={savedRoutesId}>
                  {routesCountLabel}
                </span>
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="header-menu-item"
            aria-describedby={bikesCountLabel ? garageBikesId : undefined}
            onSelect={() => activate(onGarage)}
          >
            <Warehouse size={18} aria-hidden="true" />
            <span>{t('Garage')}</span>
            {bikesCountLabel && (
              <>
                <Badge
                  className="header-menu-count"
                  variant="secondary"
                  aria-hidden="true"
                  title={bikesCountLabel}
                >
                  {bikesCount ?? '—'}
                </Badge>
                <span hidden id={garageBikesId}>
                  {bikesCountLabel}
                </span>
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="header-menu-item"
            aria-describedby={countLabel ? countId : undefined}
            onSelect={() => activate(onConnections)}
          >
            <Plug size={18} aria-hidden="true" />
            <span>{t('Connections')}</span>
            {count !== null && countLabel && (
              <Badge
                className="header-menu-count"
                variant="secondary"
                aria-hidden="true"
                title={countLabel}
              >
                {count}
              </Badge>
            )}
            {countLabel && (
              <span hidden id={countId}>
                {countLabel}
              </span>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="header-menu-item"
            onSelect={() => activate(() => setSettingsOpen(true))}
          >
            <Settings size={18} aria-hidden="true" />
            <span>{t('Settings')}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator className="header-menu-separator" />
          {(!pwaInstalled || updateAvailable) && (
            <DropdownMenuItem
              className="header-menu-item"
              aria-describedby={updateAvailable ? updateId : undefined}
              onSelect={() => activate(onPwa)}
            >
              <Download size={18} aria-hidden="true" />
              <span className={updateAvailable ? 'header-menu-update-label' : undefined}>
                {t(pwaInstallAvailable ? 'Install app' : 'App on this device')}
              </span>
              {updateAvailable && (
                <>
                  <Badge className="header-menu-count" variant="secondary" aria-hidden="true">
                    {t('Update')}
                  </Badge>
                  <span hidden id={updateId}>
                    {t(
                      'An update is ready. It will apply on the next app launch or reload, not while you are editing.',
                    )}
                  </span>
                </>
              )}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className="header-menu-item" onSelect={() => activate(onHelp)}>
            <CircleHelp size={18} aria-hidden="true" />
            <span>{t('Help and data sources')}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator className="header-menu-separator" />
          {LEGAL_DOCUMENTS.map(({ title, path }) => {
            const Icon = legalIcons[title];
            return (
              <DropdownMenuItem asChild key={path} className="header-menu-item">
                <a href={legalDocumentHref(path, i18n.language)} target="_blank" rel="noopener">
                  <Icon aria-hidden="true" />
                  <span>{t(title)}</span>
                  <ArrowUpRight className="header-menu-external" aria-hidden="true" />
                </a>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {preferencesError && (
        <Notification
          title={t('Notification')}
          variant="error"
          message={t(
            'Settings could not be loaded or saved. Safe defaults are used when needed. Your routes and drafts are unchanged.',
          )}
          onDismiss={() => setPreferencesError(false)}
        />
      )}
      {settingsOpen && (
        <Dialog
          title={t('Settings')}
          onClose={() => setSettingsOpen(false)}
          returnFocusRef={trigger}
          contentClassName="settings-dialog"
        >
          <fieldset>
            <legend>{t('Language')}</legend>
            <ToggleGroup
              type="single"
              role="radiogroup"
              aria-label={t('Language')}
              className="settings-options"
              value={i18n.resolvedLanguage}
              onValueChange={(language) => {
                if (language) void i18n.changeLanguage(language);
              }}
            >
              {(
                [
                  ['ru', 'Русский'],
                  ['en', 'English'],
                ] as const
              ).map(([value, label]) => (
                <ToggleGroupItem key={value} value={value} lang={value}>
                  {label}
                  {i18n.resolvedLanguage === value && <Check size={16} aria-hidden="true" />}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </fieldset>
          <fieldset>
            <legend>{t('Theme')}</legend>
            <ToggleGroup
              type="single"
              role="radiogroup"
              aria-label={t('Theme')}
              className="settings-options settings-theme-options"
              value={theme}
              onValueChange={(value) => {
                if (isTheme(value)) setTheme(value);
              }}
            >
              {(
                [
                  ['light', 'Light', Sun],
                  ['dark', 'Dark', Moon],
                  ['system', 'Follow system', Monitor],
                ] as const
              ).map(([value, label, Icon]) => (
                <ToggleGroupItem key={value} value={value}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{t(label)}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </fieldset>
          <fieldset>
            <legend>{t('Visual styles')}</legend>
            <div className="settings-looks">
              {(
                [
                  ['newyear', 'New Year look', <NewYearMark active={look === 'newyear'} />],
                  ['vice', 'Vice look', <ViceMark active={look === 'vice'} />],
                  ['cobalt', 'Cobalt look', <Orbit size={18} aria-hidden="true" />],
                ] as const
              ).map(([value, label, mark]) => (
                <Button
                  key={value}
                  variant="outline"
                  className={`settings-look settings-look-${value}`}
                  aria-pressed={look === value}
                  onClick={() => setLook(look === value ? 'default' : value)}
                >
                  {mark}
                  <span>{t(label)}</span>
                  {look === value && (
                    <Check className="settings-look-check" size={18} aria-hidden="true" />
                  )}
                </Button>
              ))}
            </div>
          </fieldset>
          <div className="settings-reset">
            <Button ref={resetTrigger} variant="outline" onClick={() => setResetOpen(true)}>
              <TriangleAlert size={18} aria-hidden="true" />
              {t('Reset all settings')}
            </Button>
          </div>
        </Dialog>
      )}
      {resetOpen && (
        <Dialog
          title={t('Reset all settings')}
          description={t(
            'Reset planning, library, language, theme and map settings? Saved routes and drafts will not be deleted.',
          )}
          compact
          onClose={() => setResetOpen(false)}
          initialFocusRef={cancelReset}
          returnFocusRef={resetTrigger}
        >
          <div className="button-row dialog-actions">
            <Button
              ref={cancelReset}
              className="secondary"
              variant="outline"
              onClick={() => setResetOpen(false)}
            >
              {t('Cancel')}
            </Button>
            <Button
              variant="destructive"
              className="danger"
              onClick={() => {
                if (resetPreferences()) {
                  setPreferencesError(false);
                  setResetOpen(false);
                }
              }}
            >
              {t('Reset all settings')}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
