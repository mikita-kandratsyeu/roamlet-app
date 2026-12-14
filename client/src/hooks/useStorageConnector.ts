import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  exportBackup,
  importBackup,
  parseBackup,
  type ConflictMode,
  type RouteBackup,
} from '../domain/backup';
import { BACKUP_REMINDER_TOAST, markBackupSaved } from '../domain/backupReminder';
import { decryptBackup, encryptBackup } from '../domain/encryptedBackup';
import { listBikes, listRoutes } from '../domain/storage';
import { saveGitHubRepository } from '../domain/connectorPreferences';
import { createStorageConnector } from '../services/connectors/registry';
import {
  ConnectorError,
  type BackupEntry,
  type StorageConnection,
  type StorageConnector,
} from '../services/connectors/types';

export type ConnectorOperation =
  'connecting' | 'listing' | 'uploading' | 'previewing' | 'restoring';
export type ConnectorFailure = 'local' | 'password' | ConnectorError['code'];
export interface BackupPreview {
  backup: RouteBackup;
  conflicts: number;
  bikeConflicts: number;
}

export function useStorageConnector() {
  const connector = useRef<StorageConnector | null>(null);
  const request = useRef<AbortController | null>(null);
  const [connection, setConnection] = useState<StorageConnection | null>(null);
  const [operation, setOperation] = useState<ConnectorOperation | null>(null);
  const operationRef = useRef<ConnectorOperation | null>(null);
  const [error, setError] = useState<ConnectorFailure | null>(null);
  const [connectionIssue, setConnectionIssue] = useState<ConnectorFailure | null>(null);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [listed, setListed] = useState(false);
  const [failedListing, setFailedListing] = useState(false);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [success, setSuccess] = useState<'uploaded' | 'uploaded-unencrypted' | 'restored' | null>(
    null,
  );
  const [uploadUncertain, setUploadUncertain] = useState(false);
  const uploadDispatched = useRef(false);

  const cancel = useCallback(() => {
    // The local import is an atomic transaction, not an interruptible network request.
    if (operationRef.current === 'restoring') return;
    const uploadWasDispatched = operationRef.current === 'uploading' && uploadDispatched.current;
    if (uploadWasDispatched) setUploadUncertain(true);
    uploadDispatched.current = false;
    request.current?.abort();
    request.current = null;
    operationRef.current = null;
    setOperation(null);
    setError(null);
    setSuccess(null);
    setPreview(null);
  }, []);

  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
      connector.current = null;
    },
    [],
  );

  const run = useCallback(
    async (
      kind: ConnectorOperation,
      task: (signal: AbortSignal, current: () => boolean) => Promise<void>,
      fallback: ConnectorFailure,
    ) => {
      if (operationRef.current) return;
      const controller = new AbortController();
      request.current = controller;
      operationRef.current = kind;
      setOperation(kind);
      setError(null);
      setSuccess(null);
      if (kind === 'listing') setFailedListing(false);
      const current = () => request.current === controller && !controller.signal.aborted;
      try {
        await task(controller.signal, current);
      } catch (failure) {
        if (current()) {
          const code = failure instanceof ConnectorError ? failure.code : fallback;
          setError(code);
          if (kind === 'listing') setFailedListing(true);
          if (
            kind === 'uploading' &&
            uploadDispatched.current &&
            (code === 'network' || code === 'timeout')
          )
            setUploadUncertain(true);
          if (['auth', 'permission', 'not-found', 'network', 'timeout', 'quota'].includes(code))
            setConnectionIssue(code);
        }
      } finally {
        if (request.current === controller) {
          if (kind === 'uploading') uploadDispatched.current = false;
          request.current = null;
          operationRef.current = null;
          setOperation(null);
        }
      }
    },
    [],
  );

  const connect = useCallback(
    async (config: StorageConnection) => {
      await run(
        'connecting',
        async (signal, current) => {
          const next = createStorageConnector(config);
          await next.checkConnection(signal);
          if (!current()) return;
          connector.current = next;
          if (config.provider === 'github') saveGitHubRepository(config);
          setConnectionIssue(null);
          setConnection(
            config.provider === 'github'
              ? {
                  provider: 'github',
                  owner: config.owner.trim(),
                  repository: config.repository.trim(),
                }
              : { provider: 'google-drive' },
          );
          setBackups([]);
          setListed(false);
          setFailedListing(false);
          setPreview(null);
          setUploadUncertain(false);
        },
        'network',
      );
    },
    [run],
  );

  const disconnect = useCallback(() => {
    if (operationRef.current === 'restoring') return;
    cancel();
    connector.current = null;
    setConnectionIssue(null);
    setConnection(null);
    setBackups([]);
    setListed(false);
    setFailedListing(false);
    setUploadUncertain(false);
  }, [cancel]);

  async function refresh() {
    const storage = connector.current;
    if (!storage) return;
    await run(
      'listing',
      async (signal, current) => {
        const entries = await storage.listBackups(signal);
        if (current()) {
          setConnectionIssue(null);
          setBackups(entries);
          setListed(true);
          setFailedListing(false);
          setUploadUncertain(false);
        }
      },
      'network',
    );
  }

  async function upload(password: string | null) {
    const storage = connector.current;
    if (!storage) return;
    await run(
      'uploading',
      async (signal, current) => {
        uploadDispatched.current = false;
        if (password !== null && (password.length < 12 || !password.trim())) {
          setError('password');
          return;
        }
        let invalid = 0;
        const routes = await listRoutes((count) => {
          invalid = count;
        });
        if (!current()) return;
        if (invalid) throw new Error('Invalid local routes');
        const bikes = await listBikes();
        if (!current()) return;
        const backup = exportBackup(routes, bikes);
        const payload =
          password === null
            ? new TextEncoder().encode(backup)
            : await encryptBackup(backup, password);
        if (!current()) return;
        uploadDispatched.current = true;
        const entry = await storage.uploadBackup(payload, signal, password === null);
        if (current()) {
          uploadDispatched.current = false;
          markBackupSaved();
          toast.dismiss(BACKUP_REMINDER_TOAST);
          setConnectionIssue(null);
          setBackups((entries) => [entry, ...entries.filter((item) => item.id !== entry.id)]);
          setSuccess(password === null ? 'uploaded-unencrypted' : 'uploaded');
        }
      },
      'local',
    );
  }

  async function prepareRestore(entry: BackupEntry, password: string) {
    const storage = connector.current;
    if (!storage) return;
    setPreview(null);
    await run(
      'previewing',
      async (signal, current) => {
        const payload = await storage.downloadBackup(entry, signal);
        if (!current()) return;
        setConnectionIssue(null);
        let backup: RouteBackup;
        try {
          backup = entry.unencrypted
            ? parseBackup(new TextDecoder('utf-8', { fatal: true }).decode(payload))
            : await decryptBackup(payload, password);
        } catch {
          if (current()) setError(entry.unencrypted ? 'invalid-data' : 'password');
          return;
        }
        if (!current()) return;
        const routes = await listRoutes();
        const localBikes = await listBikes();
        if (current())
          setPreview({
            backup,
            conflicts: backup.routes.filter((route) =>
              routes.some((local) => local.id === route.id),
            ).length,
            bikeConflicts: backup.bikes.filter((bike) =>
              localBikes.some((local) => local.id === bike.id),
            ).length,
          });
      },
      'local',
    );
  }

  async function restore(routeMode: ConflictMode, bikeMode: ConflictMode = routeMode) {
    const value = preview;
    if (!value) return;
    await run(
      'restoring',
      async (_signal, current) => {
        await importBackup(value.backup, routeMode, bikeMode);
        if (current()) {
          setPreview(null);
          setSuccess('restored');
        }
      },
      'local',
    );
  }

  return {
    connection,
    operation,
    error,
    connectionIssue,
    backups,
    listed,
    failedListing,
    preview,
    success,
    uploadUncertain,
    connect,
    disconnect,
    refresh,
    upload,
    prepareRestore,
    restore,
    cancel,
    dismissPreview: () => setPreview(null),
  };
}
