import { useEffect, useId, useRef, useState } from 'react';
import { BotMessageSquare, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import deepseekMark from '../assets/deepseek-mark.svg';
import openAiMarkBlack from '../assets/openai-mark-black.svg';
import openAiMarkWhite from '../assets/openai-mark-white.svg';
import openRouterMarkCloud from '../assets/openrouter-mark-cloud.svg';
import openRouterMarkInk from '../assets/openrouter-mark-ink.svg';
import { useAiRequest } from '../hooks/useAiRequest';
import {
  AI_PROVIDERS,
  aiErrorMessage,
  forgetAiConnection,
  getAiRememberAvailability,
  requestAi,
  type AiConnectionState,
  type AiProvider,
} from '../services/connectors/aiAssistant';
import { ConnectorCard } from './ConnectorCard';
import { Dialog } from './Dialog';
import { Notification } from './Notification';
import { PlannerChoice } from './PlannerChoice';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';

const providerOptions: ReadonlyArray<{
  value: AiProvider;
  icon: string;
  darkIcon?: string;
}> = [
  { value: 'openai', icon: openAiMarkBlack, darkIcon: openAiMarkWhite },
  { value: 'openrouter', icon: openRouterMarkInk, darkIcon: openRouterMarkCloud },
  { value: 'deepseek', icon: deepseekMark },
];

export function AiConnection({
  connection,
  onChange,
  online,
}: {
  connection: AiConnectionState | null;
  onChange: (connection: AiConnectionState | null) => void;
  online: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [dialog, setDialog] = useState<'settings' | 'disconnect' | null>(null);
  const cancelDisconnect = useRef<HTMLButtonElement>(null);
  const disconnect = useAiRequest<void>();
  const remembered = !!connection && 'expiresAt' in connection;
  const close = () => setDialog(null);
  const disconnected = () => {
    onChange(null);
    close();
  };
  return (
    <section className="connections-group" aria-labelledby={id}>
      <h2 id={id}>{t('Planning assistant')}</h2>
      <div className="connections-list" role="list" aria-labelledby={id}>
        <ConnectorCard
          name={t('AI assistant')}
          icon={
            <span
              className="inline-grid size-12 shrink-0 place-items-center rounded-[10px] border border-primary/20 bg-primary/10 text-primary"
              aria-hidden="true"
            >
              <BotMessageSquare size={26} strokeWidth={1.75} />
            </span>
          }
          description="Review a route plan with your own API key."
          status={connection ? 'connected' : 'disconnected'}
          connected={!!connection}
          expiresAt={remembered ? connection.expiresAt : undefined}
          tabOnly={!!connection && !remembered}
          account={
            connection
              ? `${AI_PROVIDERS[connection.provider].label} · ${connection.model}`
              : undefined
          }
          busy={false}
          onManage={() => setDialog('settings')}
          onDisconnect={() => {
            disconnect.reset();
            setDialog('disconnect');
          }}
        />
      </div>
      {dialog === 'settings' && (
        <AiSettingsDialog
          connection={connection}
          online={online}
          onClose={close}
          onConnect={(credentials) => {
            onChange(credentials);
            close();
          }}
        />
      )}
      {dialog === 'disconnect' && connection && (
        <Dialog
          title={
            remembered
              ? t('Disconnect the AI assistant?')
              : t('Disconnect the AI assistant for this tab?')
          }
          description={t('Disconnecting clears the API key. Local routes are not affected.')}
          compact
          initialFocusRef={cancelDisconnect}
          dismissible={disconnect.state.status !== 'pending'}
          onClose={close}
        >
          {disconnect.state.status === 'error' ? (
            <Notification
              title={t('AI assistant connection settings')}
              variant="error"
              message={t(disconnect.state.message)}
            />
          ) : (
            remembered &&
            !online && (
              <Notification
                title={t('AI assistant connection settings')}
                variant="warning"
                message={t('An internet connection is required to use the AI assistant.')}
              />
            )
          )}
          <div className="button-row dialog-actions">
            <Button
              ref={cancelDisconnect}
              variant="outline"
              onClick={close}
              disabled={disconnect.state.status === 'pending'}
            >
              {t('Cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={(remembered && !online) || disconnect.state.status === 'pending'}
              aria-busy={disconnect.state.status === 'pending'}
              onClick={() => {
                if (remembered) void disconnect.run(forgetAiConnection, disconnected);
                else disconnected();
              }}
            >
              {t('Disconnect')}
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function AiSettingsDialog({
  connection,
  online,
  onClose,
  onConnect,
}: {
  connection: AiConnectionState | null;
  online: boolean;
  onClose: () => void;
  onConnect: (connection: AiConnectionState) => void;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const [editing, setEditing] = useState(!connection);
  const [provider, setProvider] = useState<AiProvider>(connection?.provider ?? 'openai');
  const models = AI_PROVIDERS[provider].models;
  const [model, setModel] = useState(connection?.model ?? models[0]);
  const [keyVisible, setKeyVisible] = useState(false);
  const [hasNewKey, setHasNewKey] = useState(false);
  const reusableConnection = connection?.provider === provider ? connection : null;
  const keepRemembered = !!reusableConnection && 'sessionId' in reusableConnection && !hasNewKey;
  const [rememberOptIn, setRememberOptIn] = useState(() =>
    connection
      ? 'expiresAt' in connection
      : import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname),
  );
  const [availability, setAvailability] = useState<boolean | null>(null);
  const [availabilityError, setAvailabilityError] = useState<ReturnType<
    typeof aiErrorMessage
  > | null>(null);
  useEffect(() => {
    if (!editing || !online) return;
    const controller = new AbortController();
    void getAiRememberAvailability(controller.signal).then(
      (available) => {
        if (controller.signal.aborted) return;
        setAvailability(available);
        setAvailabilityError(null);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setAvailability(false);
        setAvailabilityError(aiErrorMessage(error));
      },
    );
    return () => controller.abort();
  }, [editing, online]);
  const { state, run, cancel, reset } = useAiRequest<AiConnectionState>();
  const busy = state.status === 'pending';
  const error =
    state.status === 'error'
      ? state.message
      : online && state.status === 'idle'
        ? availabilityError
        : null;
  const close = () => {
    cancel();
    onClose();
  };
  return (
    <Dialog
      title={t('AI assistant connection settings')}
      description={t('Connect your API key to chat about routes and review your plans.')}
      onClose={close}
      footer={
        editing && (
          <div className="button-row dialog-actions connector-modal-footer">
            <Button
              type="submit"
              form={formId}
              disabled={!online || busy || availability === null}
              aria-busy={busy}
            >
              {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              {t(busy ? 'Checking connection' : 'Verify and enable')}
            </Button>
          </div>
        )
      }
    >
      <div className="storage-connections">
        {connection && (
          <section className="connector-connection-summary" aria-label={t('Connection overview')}>
            <div>
              <span className="connector-note">{AI_PROVIDERS[connection.provider].label}</span>
              <strong>{connection.model}</strong>
            </div>
            {!editing && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                {t('Change AI settings')}
              </Button>
            )}
          </section>
        )}
        {editing && (
          <form
            id={formId}
            method="post"
            autoComplete="off"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!online || busy || availability === null) return;
              const form = new FormData(event.currentTarget);
              const key = String(form.get('key') ?? '').trim();
              setKeyVisible(false);
              const remember = availability === true && form.get('remember') === 'on';
              void run(async (signal) => {
                if (!key && !reusableConnection) throw new Error('missing-credentials');
                const credentials =
                  !key && reusableConnection
                    ? { ...reusableConnection, model }
                    : { provider, model, key };
                return requestAi(
                  credentials,
                  { action: 'check', ...(remember && 'key' in credentials && { remember: true }) },
                  signal,
                );
              }, onConnect);
            }}
          >
            <fieldset className="min-w-0" disabled={busy}>
              <legend className="mb-1.5 text-sm font-semibold">{t('AI provider')}</legend>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted/40 p-1">
                {providerOptions.map(({ value, icon, darkIcon }) => (
                  <label key={value}>
                    <input
                      className="peer sr-only"
                      type="radio"
                      name={`${formId}-provider`}
                      checked={provider === value}
                      onChange={() => {
                        reset();
                        setProvider(value);
                        setModel(AI_PROVIDERS[value].models[0]);
                        setKeyVisible(false);
                        setHasNewKey(false);
                      }}
                    />
                    <span className="flex min-h-11 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-transparent px-1 py-1.5 text-center text-muted-foreground hover:text-foreground peer-checked:border-primary/50 peer-checked:bg-primary/10 peer-checked:text-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring peer-disabled:cursor-default min-[561px]:flex-row min-[561px]:gap-2">
                      <span
                        className={`connector-provider-mark${value === 'openai' ? ' connector-provider-mark--blossom' : ''}`}
                      >
                        <img
                          src={icon}
                          alt=""
                          width={20}
                          height={20}
                          className={darkIcon ? 'dark:hidden' : 'dark:invert'}
                        />
                        {darkIcon && (
                          <img
                            src={darkIcon}
                            alt=""
                            width={20}
                            height={20}
                            className="hidden dark:block"
                          />
                        )}
                      </span>
                      {AI_PROVIDERS[value].label}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div key={`key-${provider}`} className="grid gap-1.5">
              <Label htmlFor={`${formId}-key`}>{t('API key')}</Label>
              <span className="connector-password-input">
                <Input
                  id={`${formId}-key`}
                  name="key"
                  type="text"
                  data-masked={!keyVisible}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={512}
                  required={!reusableConnection}
                  aria-describedby={reusableConnection ? `${formId}-reuse-key` : undefined}
                  disabled={busy}
                  onChange={(event) => setHasNewKey(Boolean(event.currentTarget.value.trim()))}
                />
                <Button
                  type="button"
                  variant="ghost"
                  className="connector-password-toggle"
                  aria-label={t(keyVisible ? 'Hide API key' : 'Show API key')}
                  disabled={busy}
                  onClick={() => setKeyVisible(!keyVisible)}
                >
                  {keyVisible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </Button>
              </span>
              {reusableConnection && (
                <p className="connector-note" id={`${formId}-reuse-key`}>
                  {t('Leave the API key blank to use your current key.')}
                </p>
              )}
            </div>
            <div className="connector-choice-field">
              <span>{t('Model ID')}</span>
              <PlannerChoice
                label={t('Model ID')}
                value={model}
                disabled={busy}
                options={models.map((id) => ({ value: id, label: id }))}
                onChange={(next) => {
                  reset();
                  setModel(next);
                }}
              />
            </div>
            <Label className="connector-remember-option">
              <input
                type="checkbox"
                name="remember"
                checked={keepRemembered || (availability === true && rememberOptIn)}
                onChange={(event) => setRememberOptIn(event.currentTarget.checked)}
                disabled={keepRemembered || busy || !online || availability !== true}
                aria-describedby={availability === false ? `${formId}-remember-help` : undefined}
              />
              <span>{t('Remember for 7 days')}</span>
            </Label>
            {availability === false && (
              <p className="connector-note" id={`${formId}-remember-help`}>
                {t(
                  'Saving the AI connection is unavailable here. You can still connect until the tab reloads.',
                )}
              </p>
            )}
            <p className="connector-note">
              {t('Verification may use your API quota and sends no route data.')}
            </p>
            {error ? (
              <Notification
                title={t('AI assistant connection settings')}
                variant="error"
                message={t(error)}
              />
            ) : (
              !online && (
                <Notification
                  title={t('AI assistant connection settings')}
                  variant="warning"
                  message={t('An internet connection is required to use the AI assistant.')}
                />
              )
            )}
          </form>
        )}
        <details>
          <summary>{t('Privacy and limits')}</summary>
          <p>{t('Roamlet sends your API key only to the selected provider.')}</p>
          <p>
            {t('The API key is kept only until this tab reloads unless you choose to remember it.')}
          </p>
          <p>
            {t(
              'Remembering stores the key in an encrypted cookie for up to 7 days. Disconnecting clears it from this browser.',
            )}
          </p>
          <p>
            {t(
              'OpenRouter may forward the route summary to the service that runs the selected model.',
            )}
          </p>
        </details>
      </div>
    </Dialog>
  );
}
