import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Tabs } from 'radix-ui';
import { useBackupSummary } from '../hooks/useBackupSummary';
import { Notification } from './Notification';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, LoaderCircle, RefreshCw } from 'lucide-react';
import { backupPasswordStrength, generateBackupPassword } from '../domain/backupPassword';
import { Dialog } from './Dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { PlannerChoice } from './PlannerChoice';
import type { ConflictMode } from '../domain/backup';
import type {
  useStorageConnector,
  ConnectorFailure,
  ConnectorOperation,
} from '../hooks/useStorageConnector';

const operations: Record<ConnectorOperation, string> = {
  connecting: 'Checking connection',
  listing: 'Loading cloud backups…',
  uploading: 'Preparing and uploading backup…',
  previewing: 'Downloading and checking backup…',
  restoring: 'Restoring local library…',
};

export interface StorageBackupDialogProps {
  storage: ReturnType<typeof useStorageConnector>;
  title: string;
  description: string;
  enabled: boolean;
  loading: boolean;
  error?: ConnectorFailure | null;
  connectionContent: ReactNode;
  /** Disclosure body only; this dialog owns the details and summary elements. */
  privacy: ReactNode;
  uploadSuccess: string;
  uploadCancelWarning: string;
  onClose: () => void;
}

export function StorageBackupDialog({
  storage,
  title,
  description,
  enabled,
  loading,
  error,
  connectionContent,
  privacy,
  uploadSuccess,
  uploadCancelWarning,
  onClose,
}: StorageBackupDialogProps) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [tab, setTab] = useState<'create' | 'restore'>('create');
  const [passwordProtected, setPasswordProtected] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [confirmationTouched, setConfirmationTouched] = useState(false);
  const [restorePassword, setRestorePassword] = useState('');
  const [visiblePassword, setVisiblePassword] = useState(false);
  const [visibleConfirmation, setVisibleConfirmation] = useState(false);
  const [visibleRestore, setVisibleRestore] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [selected, setSelected] = useState('');
  const [mode, setMode] = useState<ConflictMode>('copy');
  const [bikeMode, setBikeMode] = useState<ConflictMode>('copy');
  const [closeConfirm, setCloseConfirm] = useState(false);
  const keepWorking = useRef<HTMLButtonElement>(null);
  const busy = !!storage.operation || loading;
  const selectedBackup = storage.backups.find((item) => item.id === selected);
  const backupDate = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });
  const backupOptions = storage.backups.map(({ id, name, size, createdAt, unencrypted }) => {
    const details = createdAt
      ? [backupDate.format(new Date(createdAt)), name.slice(name.lastIndexOf('_') + 1).slice(0, 8)]
      : [t('Date unknown'), name];
    if (unencrypted) details.push(t('No password'));
    return { value: id, label: [...details, `${Math.ceil(size / 1024)} ${t('KiB')}`].join(' · ') };
  });
  const summary = useBackupSummary(enabled && tab === 'create', storage.success);
  const shortPassword = passwordTouched && password.length > 0 && password.length < 12;
  const mismatch = confirmationTouched && confirmation.length > 0 && password !== confirmation;
  const strength = password ? backupPasswordStrength(password) : null;
  const strengthLabel = strength
    ? t({ weak: 'Weak', fair: 'Fair', strong: 'Strong' }[strength])
    : null;
  const connection = storage.connection;

  useEffect(() => {
    setPasswordProtected(true);
    setPassword('');
    setConfirmation('');
    setRestorePassword('');
    setVisiblePassword(false);
    setVisibleConfirmation(false);
    setVisibleRestore(false);
    setGenerated(false);
    setSelected('');
    setPasswordTouched(false);
    setConfirmationTouched(false);
    setMode('copy');
    setBikeMode('copy');
  }, [connection]);

  function close() {
    if (storage.operation === 'restoring') return;
    if (storage.operation) {
      setCloseConfirm(true);
      return;
    }
    storage.cancel();
    onClose();
  }
  function changeTab(value: string) {
    if (busy || (value !== 'create' && value !== 'restore')) return;
    if (value === 'restore' && storage.uploadUncertain) void storage.refresh();
    storage.dismissPreview();
    setTab(value);
  }
  const navigation = enabled ? (
    <Tabs.List className="connector-operation-tabs" aria-label={t('Backup actions')}>
      <Tabs.Trigger value="create" disabled={busy}>
        {t('Create a backup')}
      </Tabs.Trigger>
      <Tabs.Trigger value="restore" disabled={busy}>
        {t('Restore a backup')}
      </Tabs.Trigger>
    </Tabs.List>
  ) : undefined;

  return (
    <Tabs.Root value={tab} onValueChange={changeTab}>
      <Dialog
        title={title}
        description={description}
        onClose={close}
        dismissible={storage.operation !== 'restoring'}
        navigation={navigation}
        footer={
          enabled &&
          tab === 'create' && (
            <div className="button-row dialog-actions connector-modal-footer">
              <Button
                disabled={
                  busy ||
                  summary.count === null ||
                  (passwordProtected &&
                    (password.length < 12 || !password.trim() || password !== confirmation))
                }
                onClick={() => {
                  storage.dismissPreview();
                  void storage.upload(passwordProtected ? password : null);
                }}
              >
                {t(
                  passwordProtected ? 'Create encrypted backup' : 'Create backup without password',
                )}
              </Button>
            </div>
          )
        }
      >
        <div className="storage-connections">
          {connectionContent}
          {enabled && (
            <>
              <Tabs.Content value="create" className="connector-tab-panel">
                <p className="connector-note">
                  {t('Saved routes only. Drafts, settings and tokens are not included.')}
                </p>
                <p role="status">
                  {summary.count !== null
                    ? t('{{count}} saved routes will be included', { count: summary.count })
                    : summary.failed
                      ? t('Library summary unavailable.')
                      : t('Checking saved routes…')}
                </p>
                {summary.failed && (
                  <Button variant="outline" disabled={busy} onClick={summary.retry}>
                    {t('Retry')}
                  </Button>
                )}
                <label className="connector-remember-option">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={passwordProtected}
                    disabled={busy}
                    aria-describedby={!passwordProtected ? `${id}-unencrypted-warning` : undefined}
                    onChange={(event) => {
                      setPasswordProtected(event.target.checked);
                      setPassword('');
                      setConfirmation('');
                      setPasswordTouched(false);
                      setConfirmationTouched(false);
                      setVisiblePassword(false);
                      setVisibleConfirmation(false);
                      setGenerated(false);
                    }}
                  />
                  {t('Protect backup with a password')}
                </label>
                {passwordProtected ? (
                  <fieldset className="connector-fields" disabled={busy}>
                    <legend>{t('Create a backup')}</legend>
                    <label htmlFor={`${id}-password`}>{t('Backup password')}</label>
                    <span className="connector-password-input">
                      <Input
                        id={`${id}-password`}
                        type={visiblePassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        aria-invalid={shortPassword}
                        aria-describedby={`${id}-password-help${strength ? ` ${id}-strength` : ''}`}
                        onBlur={() => setPasswordTouched(true)}
                        onChange={(event) => {
                          setPassword(event.target.value);
                          setGenerated(false);
                        }}
                      />
                      <Button
                        variant="ghost"
                        className="connector-password-toggle"
                        aria-label={t(
                          visiblePassword ? 'Hide backup password' : 'Show backup password',
                        )}
                        aria-pressed={visiblePassword}
                        onClick={() => setVisiblePassword(!visiblePassword)}
                      >
                        {visiblePassword ? (
                          <EyeOff aria-hidden="true" />
                        ) : (
                          <Eye aria-hidden="true" />
                        )}
                      </Button>
                    </span>
                    <p className="connector-note" id={`${id}-password-help`}>
                      {shortPassword
                        ? t('Use at least 12 characters.')
                        : t(
                            'Choose a password of at least 12 characters and keep it somewhere safe.',
                          )}
                    </p>
                    {strength && (
                      <div className="connector-password-strength" id={`${id}-strength`}>
                        <span role="status">
                          {t('Password strength: {{strength}} (estimate)', {
                            strength: strengthLabel,
                          })}
                        </span>
                        <span className="connector-strength-track" aria-hidden="true">
                          <span data-strength={strength} />
                        </span>
                      </div>
                    )}
                    <div className="connector-password-generator">
                      <Button
                        variant="outline"
                        onClick={() => {
                          setPassword(generateBackupPassword());
                          setConfirmation('');
                          setConfirmationTouched(false);
                          setGenerated(true);
                          setVisiblePassword(true);
                        }}
                      >
                        <RefreshCw aria-hidden="true" />
                        {t('Generate password')}
                      </Button>
                      {generated && (
                        <p role="status">
                          {t(
                            'Password generated. Save it before creating the backup, then confirm it below.',
                          )}
                        </p>
                      )}
                    </div>
                    <label htmlFor={`${id}-confirm`}>{t('Confirm backup password')}</label>
                    <span className="connector-password-input">
                      <Input
                        id={`${id}-confirm`}
                        type={visibleConfirmation ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmation}
                        aria-invalid={mismatch}
                        aria-describedby={mismatch ? `${id}-password-match` : undefined}
                        onBlur={() => setConfirmationTouched(true)}
                        onChange={(event) => {
                          setConfirmation(event.target.value);
                          setConfirmationTouched(true);
                        }}
                      />
                      <Button
                        variant="ghost"
                        className="connector-password-toggle"
                        aria-label={t(
                          visibleConfirmation
                            ? 'Hide confirmation password'
                            : 'Show confirmation password',
                        )}
                        aria-pressed={visibleConfirmation}
                        onClick={() => setVisibleConfirmation(!visibleConfirmation)}
                      >
                        {visibleConfirmation ? (
                          <EyeOff aria-hidden="true" />
                        ) : (
                          <Eye aria-hidden="true" />
                        )}
                      </Button>
                    </span>
                    {confirmation && !mismatch && password === confirmation && (
                      <p className="connector-password-match" role="status">
                        {t('Passwords match.')}
                      </p>
                    )}
                    {mismatch && (
                      <p id={`${id}-password-match`} className="connector-field-hint">
                        {t('Passwords do not match.')}
                      </p>
                    )}
                  </fieldset>
                ) : (
                  <p className="connector-field-hint" id={`${id}-unencrypted-warning`}>
                    {t(
                      'Without a password, Roamlet servers and your storage provider can read the routes during transfer. Anyone with access to the backup file can read them.',
                    )}
                  </p>
                )}
              </Tabs.Content>
              <Tabs.Content value="restore" className="connector-tab-panel">
                <Button variant="outline" disabled={busy} onClick={() => void storage.refresh()}>
                  {t('Refresh cloud backups')}
                </Button>
                {storage.uploadUncertain && (
                  <p className="connector-note" role="status">
                    {t(
                      'The upload result is unknown. Refresh the list before creating another backup.',
                    )}
                  </p>
                )}
                {!storage.listed && (
                  <p className="connector-note">
                    {t('Load your backups to choose one to restore.')}
                  </p>
                )}
                {storage.listed && !storage.backups.length && (
                  <div className="connector-empty-backups">
                    <p>{t('No cloud backups yet.')}</p>
                    <Button variant="outline" disabled={busy} onClick={() => changeTab('create')}>
                      {t('Create a backup')}
                    </Button>
                  </div>
                )}
                {!!storage.backups.length && (
                  <fieldset className="connector-fields" disabled={busy}>
                    <legend>{t('Restore a backup')}</legend>
                    <div className="connector-choice-field">
                      <span>{t('Cloud backup')}</span>
                      <PlannerChoice
                        label={t('Cloud backup')}
                        value={selected}
                        disabled={busy}
                        selectedLabel={!selected ? 'Choose a backup' : undefined}
                        options={[{ value: '', label: 'Choose a backup' }, ...backupOptions]}
                        onChange={(value) => {
                          setSelected(value);
                          if (
                            storage.backups.some((item) => item.id === value && item.unencrypted)
                          ) {
                            setRestorePassword('');
                            setVisibleRestore(false);
                          }
                          storage.dismissPreview();
                        }}
                      />
                    </div>
                    {!selectedBackup?.unencrypted && (
                      <>
                        <label htmlFor={`${id}-restore-password`}>{t('Restore password')}</label>
                        <span className="connector-password-input">
                          <Input
                            id={`${id}-restore-password`}
                            type={visibleRestore ? 'text' : 'password'}
                            autoComplete="off"
                            value={restorePassword}
                            onChange={(event) => {
                              setRestorePassword(event.target.value);
                              storage.dismissPreview();
                            }}
                          />
                          <Button
                            variant="ghost"
                            className="connector-password-toggle"
                            aria-label={t(
                              visibleRestore ? 'Hide restore password' : 'Show restore password',
                            )}
                            aria-pressed={visibleRestore}
                            onClick={() => setVisibleRestore(!visibleRestore)}
                          >
                            {visibleRestore ? (
                              <EyeOff aria-hidden="true" />
                            ) : (
                              <Eye aria-hidden="true" />
                            )}
                          </Button>
                        </span>
                        <p className="connector-note">
                          {t('Enter the password used when this backup was created.')}
                        </p>
                      </>
                    )}
                    <Button
                      variant="outline"
                      disabled={
                        !selectedBackup || (!selectedBackup.unencrypted && !restorePassword)
                      }
                      onClick={() => {
                        setMode('copy');
                        if (selectedBackup)
                          void storage.prepareRestore(selectedBackup, restorePassword);
                      }}
                    >
                      {t('Preview restoration')}
                    </Button>
                  </fieldset>
                )}
                {storage.preview && (
                  <section className="connector-preview" aria-label={t('Library import preview')}>
                    <p>
                      {t('{{count}} routes to import', {
                        count: storage.preview.backup.routes.length,
                      })}
                    </p>
                    <p>{t('{{count}} conflicting routes', { count: storage.preview.conflicts })}</p>
                    <p>
                      {t('{{count}} bikes to import', {
                        count: storage.preview.backup.bikes.length,
                      })}
                    </p>
                    <p>
                      {t('{{count}} conflicting bikes', {
                        count: storage.preview.bikeConflicts,
                      })}
                    </p>
                    <p>{t('Import changes only your library, not the route in the editor.')}</p>
                    <div className="connector-choice-field">
                      <span>{t('Conflicting routes')}</span>
                      <PlannerChoice<ConflictMode>
                        label={t('Conflicting routes')}
                        value={mode}
                        disabled={busy}
                        options={[
                          { value: 'copy', label: 'Import copies' },
                          { value: 'skip', label: 'Skip existing routes' },
                          { value: 'replace', label: 'Replace existing routes' },
                        ]}
                        onChange={setMode}
                      />
                    </div>
                    <div className="connector-choice-field">
                      <span>{t('Conflicting bikes')}</span>
                      <PlannerChoice<ConflictMode>
                        label={t('Conflicting bikes')}
                        value={bikeMode}
                        disabled={busy}
                        options={[
                          { value: 'copy', label: 'Import bike copies' },
                          { value: 'skip', label: 'Skip existing bikes' },
                          { value: 'replace', label: 'Replace existing bikes' },
                        ]}
                        onChange={setBikeMode}
                      />
                    </div>
                    {mode === 'replace' && (
                      <p>
                        {t(
                          'Confirming will replace conflicting saved routes with the backup versions.',
                        )}
                      </p>
                    )}
                    <div className="button-row">
                      <Button variant="outline" disabled={busy} onClick={storage.dismissPreview}>
                        {t('Cancel import')}
                      </Button>
                      <Button disabled={busy} onClick={() => void storage.restore(mode, bikeMode)}>
                        {t('Import routes')}
                      </Button>
                    </div>
                  </section>
                )}
              </Tabs.Content>
            </>
          )}
          <details>
            <summary>{t('Privacy and limits')}</summary>
            {privacy}
          </details>
          {enabled && tab === 'create' && summary.failed && !error && (
            <Notification
              title={title}
              variant="error"
              message={t(
                'Could not read or restore the local library. No incomplete backup was uploaded.',
              )}
            />
          )}
          {storage.operation && (
            <p role="status">
              <LoaderCircle size={18} className="connector-spinner" aria-hidden="true" />
              {t(operations[storage.operation])}
            </p>
          )}
          {storage.operation && storage.operation !== 'restoring' && (
            <Button variant="outline" onClick={close}>
              {t('Cancel operation')}
            </Button>
          )}
          {storage.success && (
            <Notification
              key={storage.success}
              title={title}
              variant="success"
              message={
                storage.success === 'uploaded'
                  ? uploadSuccess
                  : storage.success === 'uploaded-unencrypted'
                    ? t('Backup saved without a password.')
                    : t('Library restored on this device. The current editor route is unchanged.')
              }
            />
          )}
        </div>
      </Dialog>
      {closeConfirm && (
        <Dialog
          title={t('Stop this operation?')}
          description={
            storage.operation === 'uploading'
              ? uploadCancelWarning
              : t(
                  'Closing stops the current operation and clears entered passwords. Your saved routes are unchanged.',
                )
          }
          compact
          onClose={() => setCloseConfirm(false)}
          initialFocusRef={keepWorking}
        >
          <div className="button-row dialog-actions">
            <Button ref={keepWorking} variant="outline" onClick={() => setCloseConfirm(false)}>
              {t('Keep working')}
            </Button>
            <Button
              disabled={storage.operation === 'restoring'}
              onClick={() => {
                storage.cancel();
                setCloseConfirm(false);
                onClose();
              }}
            >
              {t('Stop and close')}
            </Button>
          </div>
        </Dialog>
      )}
    </Tabs.Root>
  );
}
