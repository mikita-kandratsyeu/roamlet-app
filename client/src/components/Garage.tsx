import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowLeft, BotMessageSquare, Pencil, Plus, Trash2, Warehouse } from 'lucide-react';
import type { Bike } from '../domain/bike';
import { buildAiGarageBikes } from '../domain/bike';
import { deleteBike, listBikes, saveBike } from '../domain/storage';
import { formatNumber, translateMessage } from '../i18n';
import type { AiConnectionState } from '../services/connectors/aiAssistant';
import { AiRouteChat } from './AiRouteChat';
import { BikeEditorDialog } from './BikeEditorDialog';
import { BikeTypeIcon, bikeTypeLabelKey } from './BikeTypeIcon';
import { Dialog } from './Dialog';
import { Button } from './ui/button';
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
  const [bikes, setBikes] = useState<Bike[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Bike | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Bike | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatFocusId, setChatFocusId] = useState<string | null>(focusBikeId ?? null);

  const garageContext = useMemo(
    () => (connection ? buildAiGarageBikes(bikes, chatFocusId) : null),
    [bikes, chatFocusId, connection],
  );
  const showChat = Boolean(garageContext && garageContext.length > 0 && chatOpen);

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

  function closeChat() {
    setChatOpen(false);
    chatTrigger.current?.focus({ preventScroll: true });
  }

  return (
    <section className="library-screen garage-screen" role="region" aria-label={t('Bicycle garage')}>
      <header className="library-screen-header">
        <div className="library-screen-heading">
          <Warehouse size={22} aria-hidden="true" />
          <h1>{t('Bicycle garage')}</h1>
        </div>
        <nav className="comparison-screen-navigation" aria-label={t('Garage navigation')}>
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
          <Button
            ref={back}
            variant="ghost"
            className="back-to-map-button"
            onClick={onClose}
            aria-label={t('Back to map')}
            title={t('Back to map')}
          >
            <ArrowLeft size={18} aria-hidden="true" />
            <span>{t('Back to map')}</span>
          </Button>
        </nav>
      </header>
      <div
        className={`library-screen-scroll garage-screen-workspace${showChat ? ' garage-chat-open' : ''}`}
      >
        <div>
          <p className="library-screen-description">
            {t(
              'Store bikes on this device with personal flat-ground speed and maintenance notes. Choosing a bike in the planner fills in cycling speed and route profile.',
            )}
          </p>
          <div className="library-toolbar">
            <Button
              variant="outline"
              disabled={loading || busy || loadFailed}
              onClick={() => setEditing('new')}
            >
              <Plus size={16} aria-hidden="true" />
              {t('Add bike')}
            </Button>
          </div>
          {error && (
            <p className="connector-field-hint" role="alert">
              {translateMessage(error)}
            </p>
          )}
          {loading && <p role="status">{t('Loading garage…')}</p>}
          {loadFailed && (
            <p role="alert">{t('Unable to load garage bikes. Your saved bikes remain on this device.')}</p>
          )}
          {!loading && !loadFailed && bikes.length === 0 && (
            <div className="garage-empty">
              <p>{t('No bikes in your garage yet.')}</p>
              <Button variant="outline" onClick={() => setEditing('new')}>
                <Plus size={16} aria-hidden="true" />
                {t('Add your first bike')}
              </Button>
            </div>
          )}
          {!loading && !loadFailed && bikes.length > 0 && (
            <ul className="library-route-grid" aria-label={t('Garage bikes')}>
              {bikes.map((bike) => (
                <li key={bike.id} className="garage-bike-card">
                  <div className="garage-bike-card-header">
                    <BikeTypeIcon type={bike.type} />
                    <div>
                      <div className="garage-bike-card-title">
                        {bike.name.trim() || t(bikeTypeLabelKey(bike.type))}
                      </div>
                      <span className="garage-bike-meta">
                        <span>{t(bikeTypeLabelKey(bike.type))}</span>
                        <span>{t('{{speed}} km/h', { speed: formatNumber(bike.speedKmh) })}</span>
                        <span>
                          {t('{{count}} maintenance entries', {
                            count: formatNumber(bike.maintenance.length),
                          })}
                        </span>
                      </span>
                    </div>
                  </div>
                  <div className="garage-bike-actions">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setChatFocusId(bike.id);
                        setEditing(bike);
                      }}
                    >
                      <Pencil size={16} aria-hidden="true" />
                      {t('Edit bike')}
                    </Button>
                    {connection && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setChatFocusId(bike.id);
                          setChatOpen(true);
                        }}
                      >
                        <BotMessageSquare size={16} aria-hidden="true" />
                        {t('Garage chat')}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => setDeleting(bike)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                      {t('Delete bike')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        {showChat && garageContext && (
          <AiRouteChat
            id="ai-garage-chat"
            connection={connection!}
            online={online}
            open
            garageBikes={garageContext}
            onClose={closeChat}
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
                    setDeleting(null);
                  }, t('Bike deleted.'))
                }
              >
                {t('Delete bike')}
              </Button>
            </div>
          }
        >
          <p>
            {t('This removes the bike from your garage. Saved routes stay on this device.')}
          </p>
        </Dialog>
      )}
    </section>
  );
}