import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import {
  BIKE_TYPES,
  DEFAULT_BIKE_SPEED_KMH,
  MAINTENANCE_KINDS,
  maintenanceLabelKey,
  newestMaintenanceId,
  newBike,
  validateBike,
  type Bike,
  type BikeMaintenanceEntry,
  type BikeType,
  type MaintenanceKind,
} from '../domain/bike';
import { formatNumber, locale, translateMessage } from '../i18n';
import { Dialog } from './Dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { PlannerChoice } from './PlannerChoice';
import { bikeTypeLabelKey } from './BikeTypeIcon';
import { LocalDatePicker } from './LocalDatePicker';

const BIKE_EDITOR_ERROR_TOAST = 'bike-editor-error';

export function BikeEditorDialog({
  bike: initial,
  onClose,
  onSave,
}: {
  bike?: Bike;
  onClose: () => void;
  onSave: (bike: Bike) => Promise<void>;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const [bike, setBike] = useState(() => initial ?? newBike());
  const [busy, setBusy] = useState(false);
  const [nameInvalid, setNameInvalid] = useState(false);
  const [expandedMaintenance, setExpandedMaintenance] = useState<ReadonlySet<string>>(() => {
    const newest = newestMaintenanceId((initial ?? newBike()).maintenance);
    return new Set(newest ? [newest] : []);
  });

  function update<Type extends keyof Bike>(key: Type, value: Bike[Type]) {
    setBike((current) => ({ ...current, [key]: value }));
  }

  function changeType(type: BikeType) {
    setBike((current) => ({
      ...current,
      type,
      speedKmh: DEFAULT_BIKE_SPEED_KMH[type],
    }));
  }

  function addMaintenance() {
    const entry: BikeMaintenanceEntry = {
      id: crypto.randomUUID(),
      date: new Date().toISOString().slice(0, 10),
      kind: 'general',
      note: '',
    };
    update('maintenance', [...bike.maintenance, entry]);
    setExpandedMaintenance(new Set([entry.id]));
  }

  function toggleMaintenance(id: string) {
    setExpandedMaintenance((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function updateMaintenance(id: string, patch: Partial<BikeMaintenanceEntry>) {
    update(
      'maintenance',
      bike.maintenance.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    );
  }

  function removeMaintenance(id: string) {
    update(
      'maintenance',
      bike.maintenance.filter((entry) => entry.id !== id),
    );
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setNameInvalid(false);
    toast.dismiss(BIKE_EDITOR_ERROR_TOAST);
    try {
      const name = bike.name.trim();
      if (!name) {
        setNameInvalid(true);
        toast.error(translateMessage('Enter a bike name.'), { id: BIKE_EDITOR_ERROR_TOAST });
        document.getElementById(`${formId}-name`)?.focus();
        return;
      }
      const next = { ...bike, name };
      validateBike(next);
      await onSave(next);
      onClose();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Invalid bike data.';
      toast.error(translateMessage(message), { id: BIKE_EDITOR_ERROR_TOAST });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      wide
      title={t(initial ? 'Edit bike' : 'Add bike')}
      onClose={() => !busy && onClose()}
      footer={
        <div className="button-row dialog-actions garage-dialog-footer">
          <Button disabled={busy} onClick={() => void submit()}>
            {t('Save bike')}
          </Button>
        </div>
      }
    >
      <div className="route-library garage-dialog-content library-dialog-content">
        <div className="garage-editor-fields">
          <div className="garage-editor-field">
            <Label htmlFor={`${formId}-name`}>{t('Bike name')}</Label>
            <Input
              id={`${formId}-name`}
              autoComplete="off"
              value={bike.name}
              maxLength={120}
              required
              aria-invalid={nameInvalid || undefined}
              onChange={(event) => {
                update('name', event.target.value);
                if (nameInvalid) setNameInvalid(false);
              }}
            />
          </div>
          <div className="garage-editor-field">
            <Label>{t('Bike type')}</Label>
            <PlannerChoice
              label={t('Bike type')}
              value={bike.type}
              options={BIKE_TYPES.map((type) => ({
                value: type,
                label: bikeTypeLabelKey(type),
              }))}
              onChange={(type) => changeType(type as BikeType)}
              disabled={busy}
            />
          </div>
          <div className="garage-editor-field">
            <Label htmlFor={`${formId}-speed`}>{t('Personal speed (km/h)')}</Label>
            <Input
              id={`${formId}-speed`}
              type="number"
              autoComplete="off"
              inputMode="decimal"
              min={1}
              max={80}
              step="0.1"
              value={String(bike.speedKmh)}
              onChange={(event) => update('speedKmh', Number(event.target.value))}
            />
          </div>
          <div className="garage-editor-field">
            <Label htmlFor={`${formId}-note`}>{t('Bike notes')}</Label>
            <Textarea
              id={`${formId}-note`}
              autoComplete="off"
              value={bike.note}
              maxLength={2000}
              onChange={(event) => update('note', event.target.value)}
            />
          </div>
        </div>
        <section className="garage-maintenance" aria-label={t('Maintenance history')}>
          <div className="garage-maintenance-header">
            <h2>{t('Maintenance history')}</h2>
            <Button
              type="button"
              variant="outline"
              className="garage-maintenance-add"
              disabled={busy}
              onClick={addMaintenance}
            >
              <Plus size={18} aria-hidden="true" />
              {t('Add maintenance entry')}
            </Button>
          </div>
          {bike.maintenance.length === 0 && (
            <p className="connector-note">{t('No maintenance entries yet.')}</p>
          )}
          <ul className="garage-maintenance-list">
            {[...bike.maintenance]
              .sort((left, right) => {
                const byDate = right.date.localeCompare(left.date);
                if (byDate !== 0) return byDate;
                return bike.maintenance.indexOf(right) - bike.maintenance.indexOf(left);
              })
              .map((entry) => {
                const open = expandedMaintenance.has(entry.id);
                const panelId = `${formId}-${entry.id}-panel`;
                const service = t(maintenanceLabelKey(entry.kind));
                const date = new Date(
                  Number(entry.date.slice(0, 4)),
                  Number(entry.date.slice(5, 7)) - 1,
                  Number(entry.date.slice(8, 10)),
                ).toLocaleDateString(locale(), {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                });
                return (
                  <li
                    key={entry.id}
                    className="garage-maintenance-item"
                    data-open={open ? 'true' : 'false'}
                  >
                    <button
                      type="button"
                      className="garage-maintenance-summary"
                      aria-expanded={open}
                      aria-controls={panelId}
                      aria-label={t(
                        open ? 'Hide {{service}} from {{date}}' : 'Show {{service}} from {{date}}',
                        { service, date },
                      )}
                      onClick={() => toggleMaintenance(entry.id)}
                    >
                      <ChevronDown size={16} aria-hidden="true" />
                      <span className="garage-maintenance-summary-date">{date}</span>
                      <span className="garage-maintenance-summary-service">{service}</span>
                      {entry.odometerKm !== undefined && (
                        <span className="garage-maintenance-summary-odometer">
                          {t('{{odometer}} km', { odometer: formatNumber(entry.odometerKm) })}
                        </span>
                      )}
                      {entry.note.trim() && (
                        <span className="garage-maintenance-summary-note">{entry.note.trim()}</span>
                      )}
                    </button>
                    {open && (
                      <div id={panelId} className="garage-maintenance-panel">
                        <div className="garage-maintenance-grid">
                          <div>
                            <LocalDatePicker
                              label={t('Service date')}
                              value={entry.date}
                              disabled={busy}
                              onChange={(date) => updateMaintenance(entry.id, { date })}
                            />
                          </div>
                          <div>
                            <Label>{t('Service type')}</Label>
                            <PlannerChoice
                              label={t('Service type')}
                              value={entry.kind}
                              options={MAINTENANCE_KINDS.map((kind) => ({
                                value: kind,
                                label: t(maintenanceLabelKey(kind)),
                              }))}
                              onChange={(kind) =>
                                updateMaintenance(entry.id, { kind: kind as MaintenanceKind })
                              }
                              disabled={busy}
                            />
                          </div>
                          <div>
                            <Label htmlFor={`${formId}-${entry.id}-odometer`}>
                              {t('Odometer (km)')}
                            </Label>
                            <Input
                              id={`${formId}-${entry.id}-odometer`}
                              type="number"
                              autoComplete="off"
                              inputMode="decimal"
                              min={0}
                              value={entry.odometerKm === undefined ? '' : String(entry.odometerKm)}
                              onChange={(event) =>
                                updateMaintenance(entry.id, {
                                  odometerKm:
                                    event.target.value === ''
                                      ? undefined
                                      : Number(event.target.value),
                                })
                              }
                            />
                          </div>
                        </div>
                        <div>
                          <Label htmlFor={`${formId}-${entry.id}-note`}>{t('Service notes')}</Label>
                          <Textarea
                            id={`${formId}-${entry.id}-note`}
                            autoComplete="off"
                            value={entry.note}
                            maxLength={500}
                            onChange={(event) =>
                              updateMaintenance(entry.id, { note: event.target.value })
                            }
                          />
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          className="garage-maintenance-remove"
                          disabled={busy}
                          onClick={() => removeMaintenance(entry.id)}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                          {t('Remove maintenance entry')}
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
          </ul>
        </section>
      </div>
    </Dialog>
  );
}
