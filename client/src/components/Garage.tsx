import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  ArrowLeft,
  BotMessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Search,
  Star,
  Trash2,
  Warehouse,
} from 'lucide-react';
import type { Bike } from '../domain/bike';
import {
  bikeMatchesQuery,
  buildAiGarageBikes,
  maintenanceLabelKey,
  newestMaintenanceId,
} from '../domain/bike';
import { loadPreferences, PREFERENCES_CHANGE_EVENT, savePreferences } from '../domain/preferences';
import { deleteBike, listBikes, saveBike } from '../domain/storage';
import { useRouteChatResize } from '../hooks/useRouteChatResize';
import { formatNumber, locale, translateMessage } from '../i18n';
import type { AiConnectionState } from '../services/connectors/aiAssistant';
import { AiRouteChat } from './AiRouteChat';
import { BikeEditorDialog } from './BikeEditorDialog';
import { BikeTypeIcon, bikeTypeLabelKey } from './BikeTypeIcon';
import { Dialog } from './Dialog';
import { Button } from './ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Input } from './ui/input';
import { Label } from './ui/label';
import './Library.css';
import './Garage.css';

export function Garage({
  onClose,
  online,
  connection,
  focusBikeId,
}: {
  onClose: () => void;
  online: boolean;
  connection?: AiConnectionState | null;
  focusBikeId?: string | null;
}) {
  const { t } = useTranslation();
  const back = useRef<HTMLButtonElement>(null);
  const chatTrigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [bikes, setBikes] = useState<Bike[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Bike | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Bike | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatFocusId, setChatFocusId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [defaultBikeId, setDefaultBikeId] = useState(() => loadPreferences().defaultBikeId);
  const chatResize = useRouteChatResize();

  const includedBikeId = bikes.some((bike) => bike.id === chatFocusId) ? chatFocusId : null;
  const garageContext = useMemo(
    () => (connection ? buildAiGarageBikes(bikes, includedBikeId) : null),
    [bikes, includedBikeId, connection],
  );
  const garageChoices = useMemo(
    () =>
      bikes.map((bike) => ({
        id: bike.id,
        name: bike.name.trim() || t('Unnamed bike'),
        type: bike.type,
        speedKmh: bike.speedKmh,
        maintenanceCount: bike.maintenance.length,
        ...(bike.note.trim() && { note: bike.note.trim() }),
      })),
    [bikes, t],
  );
  const showChat = Boolean(garageContext && garageContext.length > 0 && chatOpen);
  const hasFilters = Boolean(query.trim() || favoriteOnly);
  const defaultBike = bikes.find((bike) => bike.id === defaultBikeId);

  const filtered = useMemo(
    () =>
      bikes.filter((bike) => {
        const typeLabel = t(bikeTypeLabelKey(bike.type));
        return bikeMatchesQuery(bike, query, typeLabel) && (!favoriteOnly || bike.favorite);
      }),
    [bikes, favoriteOnly, query, t],
  );

  const bikeGroups = useMemo(() => {
    const favorites = filtered.filter((bike) => bike.favorite);
    const rest = filtered.filter((bike) => !bike.favorite);
    return [
      { label: t('Favorites'), heading: t('Favorites'), bikes: favorites },
      {
        label: t('Garage bikes'),
        heading: favorites.length ? t('Other bikes') : null,
        bikes: rest,
      },
    ].filter((group) => group.bikes.length > 0);
  }, [filtered, t]);

  useEffect(() => {
    const syncDefault = () => setDefaultBikeId(loadPreferences().defaultBikeId);
    window.addEventListener(PREFERENCES_CHANGE_EVENT, syncDefault);
    return () => window.removeEventListener(PREFERENCES_CHANGE_EVENT, syncDefault);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    void listBikes()
      .then((items) => {
        if (active) setBikes(items);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function refresh() {
    setBikes(await listBikes());
  }

  async function mutate(action: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await toast.promise(action(), {
        loading: t('Updating your garage…'),
        success,
        error: (cause: unknown) =>
          translateMessage(cause instanceof Error ? cause.message : 'Unable to update garage.'),
      });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update garage.');
    } finally {
      setBusy(false);
    }
  }

  function toggleDefault(bike: Bike) {
    const next = defaultBikeId === bike.id ? null : bike.id;
    if (!savePreferences({ defaultBikeId: next })) {
      setError('Unable to update garage.');
      return;
    }
    setDefaultBikeId(next);
  }

  async function toggleFavorite(bike: Bike) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await saveBike({ ...bike, favorite: !bike.favorite });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update garage.');
    } finally {
      setBusy(false);
    }
  }

  function closeChat() {
    setChatOpen(false);
    chatTrigger.current?.focus({ preventScroll: true });
  }

  function openEditor(bike: Bike) {
    setChatFocusId(bike.id);
    setEditing(bike);
  }

  function resetFilters() {
    setQuery('');
    setFavoriteOnly(false);
    searchInput.current?.focus();
  }

  function renderBikeCard(bike: Bike) {
    const typeLabel = t(bikeTypeLabelKey(bike.type));
    const title = bike.name.trim() || t('Unnamed bike');
    const isDefault = defaultBikeId === bike.id;
    const latestId = newestMaintenanceId(bike.maintenance);
    const latest = bike.maintenance.find((entry) => entry.id === latestId);
    const latestDate =
      latest &&
      new Date(
        Number(latest.date.slice(0, 4)),
        Number(latest.date.slice(5, 7)) - 1,
        Number(latest.date.slice(8, 10)),
      ).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
    const selected =
      focusBikeId === bike.id ||
      chatFocusId === bike.id ||
      (editing !== null && editing !== 'new' && editing.id === bike.id) ||
      deleting?.id === bike.id;
    return (
      <li key={bike.id} className="library-route" data-selected={selected ? 'true' : undefined}>
        <div className="library-activity-icon garage-bike-icon" aria-hidden="true">
          <BikeTypeIcon type={bike.type} size={32} />
        </div>
        <Button
          variant="ghost"
          className="library-open library-route-body"
          title={title}
          disabled={busy}
          onClick={() => openEditor(bike)}
        >
          <strong className="library-route-title" title={title}>
            {title}
          </strong>
          <span className="library-route-facts">
            <span className="library-route-meta">
              {isDefault && (
                <span className="garage-default-badge">{t('Default for new routes')}</span>
              )}
              {title !== typeLabel && <span className="library-activity">{typeLabel}</span>}
              <span className="library-distance">
                {t('{{speed}} km/h', { speed: formatNumber(bike.speedKmh) })}
              </span>
              <span className="library-updated">
                {latest && latestDate
                  ? t('{{service}} · {{date}}', {
                      service: t(maintenanceLabelKey(latest.kind)),
                      date: latestDate,
                    })
                  : t('{{count}} maintenance entries', {
                      count: formatNumber(bike.maintenance.length),
                    })}
              </span>
            </span>
          </span>
          {bike.note.trim() && <span className="route-description">{bike.note.trim()}</span>}
        </Button>
        <div
          className="library-actions"
          role="group"
          aria-label={t('Actions for {{name}}', { name: title })}
        >
          <Button
            variant="ghost"
            className="icon-button library-favorite-action"
            disabled={busy}
            title={t(bike.favorite ? 'Remove from favorites' : 'Add to favorites')}
            aria-label={t(bike.favorite ? 'Remove from favorites' : 'Add to favorites')}
            aria-pressed={bike.favorite ?? false}
            onClick={() => void toggleFavorite(bike)}
          >
            <Star size={18} aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            className="icon-button garage-default-action"
            disabled={busy}
            title={t(
              isDefault ? 'Stop using {{name}} for new routes' : 'Use {{name}} for new routes',
              { name: title },
            )}
            aria-label={t(
              isDefault ? 'Stop using {{name}} for new routes' : 'Use {{name}} for new routes',
              { name: title },
            )}
            aria-pressed={isDefault}
            onClick={() => toggleDefault(bike)}
          >
            <Pin size={18} aria-hidden="true" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="icon-button library-more-action"
                disabled={busy}
                aria-label={t('More actions for {{name}}', { name: title })}
              >
                <MoreHorizontal size={18} aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="library-route-menu" collisionPadding={12}>
              <DropdownMenuItem disabled={busy} onSelect={() => openEditor(bike)}>
                <Pencil size={18} aria-hidden="true" />
                {t('Edit bike')}
              </DropdownMenuItem>
              {connection && (
                <DropdownMenuItem
                  disabled={busy}
                  onSelect={() => {
                    setChatFocusId(bike.id);
                    setChatOpen(true);
                  }}
                >
                  <BotMessageSquare size={18} aria-hidden="true" />
                  {t('Garage chat')}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                disabled={busy}
                variant="destructive"
                className="library-delete-action"
                onSelect={() => setDeleting(bike)}
              >
                <Trash2 size={18} aria-hidden="true" />
                {t('Delete bike')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </li>
    );
  }

  return (
    <section
      className={`library-screen garage-screen${showChat ? ' garage-chat-open' : ''}`}
      role="region"
      aria-label={t('Garage')}
      style={showChat ? chatResize.style : undefined}
    >
      <header className="library-screen-header garage-screen-header">
        <div className="library-screen-heading garage-screen-heading">
          <Warehouse size={22} aria-hidden="true" />
          <h1>{t('Garage')}</h1>
        </div>
        <div
          className="garage-screen-header-actions"
          role="toolbar"
          aria-label={t('Garage navigation')}
        >
          {garageContext && garageContext.length > 0 && (
            <Button
              ref={chatTrigger}
              variant="ghost"
              className="header-menu-trigger header-chat-trigger"
              aria-label={t('Garage chat')}
              title={t('Garage chat')}
              aria-expanded={showChat}
              aria-controls="ai-garage-chat"
              onClick={showChat ? closeChat : () => setChatOpen(true)}
            >
              <BotMessageSquare size={19} aria-hidden="true" />
              <span>{t('Garage chat')}</span>
            </Button>
          )}
          <Button ref={back} variant="ghost" className="back-to-map-button" onClick={onClose}>
            <ArrowLeft size={18} aria-hidden="true" />
            {t('Back to map')}
          </Button>
        </div>
      </header>
      <div className={`garage-screen-body${showChat ? ' garage-chat-open' : ''}`}>
        <div className="library-screen-scroll garage-screen-workspace">
          <div className="route-library garage-library">
            <p className="library-screen-description garage-screen-description">
              {t(
                'Store bikes on this device with personal flat-ground speed and maintenance notes. Choosing a bike in the planner fills in cycling speed and route profile.',
              )}
            </p>
            <div className="library-toolbar garage-toolbar">
              {bikes.length > 0 && (
                <Label className="library-search garage-search">
                  <Search size={18} aria-hidden="true" />
                  <Input
                    ref={searchInput}
                    autoComplete="off"
                    aria-label={t('Search garage bikes')}
                    placeholder={t('Find a bike in your garage…')}
                    value={query}
                    disabled={loading || busy || loadFailed}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </Label>
              )}
              <div className="garage-toolbar-actions">
                {bikes.length > 0 && (
                  <Button
                    variant="outline"
                    className="library-favorite-filter"
                    disabled={loading || busy || loadFailed}
                    aria-pressed={favoriteOnly}
                    onClick={() => setFavoriteOnly((value) => !value)}
                  >
                    <Star size={16} aria-hidden="true" />
                    {t('Favorites only')}
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="library-open-action"
                  disabled={loading || busy || loadFailed}
                  onClick={() => setEditing('new')}
                >
                  <Plus size={18} aria-hidden="true" />
                  {t('Add bike')}
                </Button>
              </div>
            </div>
            {defaultBike && (
              <p className="garage-default-note" role="status">
                {t('New cycling routes start with {{name}}.', {
                  name: defaultBike.name.trim() || t(bikeTypeLabelKey(defaultBike.type)),
                })}
              </p>
            )}
            {error && (
              <p className="error-inline" role="alert">
                {translateMessage(error)}
              </p>
            )}
            {loading && (
              <p className="library-progress garage-progress" role="status">
                {t('Loading garage…')}
              </p>
            )}
            {loading ? null : loadFailed ? (
              <div className="library-empty library-load-error">
                <Warehouse size={34} aria-hidden="true" />
                <h3>{t('Unable to load garage bikes. Your saved bikes remain on this device.')}</h3>
              </div>
            ) : !bikes.length ? (
              <div className="library-empty">
                <Warehouse size={34} aria-hidden="true" />
                <h3>{t('No bikes in your garage yet.')}</h3>
                <p>
                  {t(
                    'Add a bike with your flat-ground speed. The planner can apply it to new cycling routes.',
                  )}
                </p>
                <Button variant="outline" onClick={() => setEditing('new')}>
                  <Plus size={18} aria-hidden="true" />
                  {t('Add your first bike')}
                </Button>
              </div>
            ) : !filtered.length ? (
              <div className="library-empty library-no-match">
                <Search size={30} aria-hidden="true" />
                <h3>{t('No bikes match your search.')}</h3>
                <p>{t('Try another name or a word from the description.')}</p>
                <Button variant="outline" disabled={!hasFilters} onClick={resetFilters}>
                  {t('Reset search and filters')}
                </Button>
              </div>
            ) : (
              <>
                {hasFilters && (
                  <div className="library-summary" role="status">
                    <span>
                      {t('{{count}} matching bikes', { count: formatNumber(filtered.length) })}
                    </span>
                  </div>
                )}
                {bikeGroups.map(({ label, heading, bikes: groupBikes }) => (
                  <div key={label} className="library-route-group">
                    {heading && (
                      <h2 className="library-route-group-heading">
                        {heading} <span>{formatNumber(groupBikes.length)}</span>
                      </h2>
                    )}
                    <ul
                      className="library-list garage-bike-list"
                      aria-label={label}
                      aria-busy={busy}
                    >
                      {groupBikes.map((bike) => renderBikeCard(bike))}
                    </ul>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
        {showChat && garageContext && (
          <AiRouteChat
            id="ai-garage-chat"
            connection={connection!}
            online={online}
            open
            garageBikes={garageContext}
            garageChoices={garageChoices}
            garageFocusId={includedBikeId}
            onGarageFocus={setChatFocusId}
            onClose={closeChat}
          />
        )}
        {showChat && (
          <div
            {...chatResize.handle}
            className="route-chat-resize"
            aria-controls="ai-garage-chat"
            aria-label={t('Resize route chat')}
            title={t('Resize route chat')}
          />
        )}
      </div>
      {editing && (
        <BikeEditorDialog
          bike={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSave={(bike) => mutate(() => saveBike(bike), t('Bike saved.'))}
        />
      )}
      {deleting && (
        <Dialog
          title={t('Delete bike?')}
          onClose={() => !busy && setDeleting(null)}
          footer={
            <div className="button-row dialog-actions">
              <Button variant="ghost" disabled={busy} onClick={() => setDeleting(null)}>
                {t('Cancel')}
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() =>
                  void mutate(async () => {
                    await deleteBike(deleting.id);
                    if (chatFocusId === deleting.id) setChatFocusId(null);
                    if (loadPreferences().defaultBikeId === deleting.id)
                      savePreferences({ defaultBikeId: null });
                    setDeleting(null);
                  }, t('Bike deleted.'))
                }
              >
                {t('Delete bike')}
              </Button>
            </div>
          }
        >
          <p>{t('This removes the bike from your garage. Saved routes stay on this device.')}</p>
        </Dialog>
      )}
    </section>
  );
}
