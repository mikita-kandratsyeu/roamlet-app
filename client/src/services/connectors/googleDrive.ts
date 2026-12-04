import {
  isBackupTimestamp,
  isDriveBackupName,
  isUnencryptedBackup,
} from '../../../../shared/backup-metadata.mjs';
import { connectorJson, connectorRequest, CONNECTOR_TRANSPORT_MAX_BYTES } from './http';
import {
  ConnectorError,
  type BackupEntry,
  type GoogleDriveStorageConnection,
  type StorageConnector,
} from './types';
function backupEntry(value: unknown): BackupEntry {
  if (
    !value ||
    typeof value !== 'object' ||
    !('id' in value) ||
    typeof value.id !== 'string' ||
    !/^[A-Za-z0-9_-]{1,200}$/.test(value.id) ||
    !('name' in value) ||
    typeof value.name !== 'string' ||
    !isDriveBackupName(value.name) ||
    !('size' in value) ||
    typeof value.size !== 'number' ||
    !Number.isSafeInteger(value.size) ||
    value.size < 52
  )
    throw new ConnectorError('invalid-data');
  const createdAt = 'createdAt' in value ? value.createdAt : undefined;
  if (createdAt !== undefined && !isBackupTimestamp(createdAt))
    throw new ConnectorError('invalid-data');
  if (value.size > CONNECTOR_TRANSPORT_MAX_BYTES) throw new ConnectorError('too-large');
  return {
    id: value.id,
    name: value.name,
    size: value.size,
    ...(createdAt && { createdAt }),
    ...(isUnencryptedBackup(value.name) && { unencrypted: true }),
  };
}
export class GoogleDriveStorageConnector implements StorageConnector {
  constructor(connection: GoogleDriveStorageConnection) {
    if (connection?.provider !== 'google-drive') throw new ConnectorError('configuration');
  }
  async checkConnection(signal?: AbortSignal): Promise<void> {
    await connectorJson('google-drive', 'check', {}, signal);
  }
  async listBackups(signal?: AbortSignal): Promise<BackupEntry[]> {
    const value = await connectorJson('google-drive', 'list', {}, signal);
    if (!Array.isArray(value.backups) || value.backups.length > 1000)
      throw new ConnectorError('invalid-data');
    const entries = value.backups.map(backupEntry);
    if (new Set(entries.map((entry) => entry.id)).size !== entries.length)
      throw new ConnectorError('invalid-data');
    return entries;
  }
  async uploadBackup(
    data: Uint8Array,
    signal?: AbortSignal,
    unencrypted = false,
  ): Promise<BackupEntry> {
    if (!(data instanceof Uint8Array) || data.length < 52) throw new ConnectorError('invalid-data');
    if (data.length > CONNECTOR_TRANSPORT_MAX_BYTES) throw new ConnectorError('too-large');
    const params: Record<string, string> = unencrypted ? { protection: 'none' } : {};
    const bytes = await connectorRequest('google-drive', 'upload', params, signal, data);
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new ConnectorError('invalid-data');
    }
    if (!value || typeof value !== 'object' || !('backup' in value))
      throw new ConnectorError('invalid-data');
    const entry = backupEntry(value.backup);
    if (entry.size !== data.length || !!entry.unencrypted !== unencrypted)
      throw new ConnectorError('invalid-data');
    return entry;
  }
  async downloadBackup(entry: BackupEntry, signal?: AbortSignal): Promise<Uint8Array> {
    const expected = backupEntry(entry);
    const bytes = await connectorRequest(
      'google-drive',
      'download',
      { id: expected.id, size: String(expected.size) },
      signal,
    );
    if (bytes.length !== expected.size) throw new ConnectorError('invalid-data');
    return bytes;
  }
}
