import {
  githubBackupTimestamp,
  isUnencryptedBackup,
  LEGACY_BACKUP_NAME,
} from '../../../../shared/backup-metadata.mjs';
import {
  ConnectorError,
  type BackupEntry,
  type StorageConnection,
  type StorageConnector,
} from './types';
import { githubJson, githubRequest, GITHUB_TRANSPORT_MAX_BYTES } from './githubSession';

function entry(value: unknown): BackupEntry {
  if (
    !value ||
    typeof value !== 'object' ||
    !('id' in value) ||
    typeof value.id !== 'string' ||
    !('name' in value) ||
    typeof value.name !== 'string' ||
    value.id !== `roamlet-backups/${value.name}` ||
    !('size' in value) ||
    typeof value.size !== 'number' ||
    !Number.isSafeInteger(value.size) ||
    value.size <= 0
  )
    throw new ConnectorError('invalid-data');
  const createdAt = githubBackupTimestamp(value.name);
  if (!createdAt && !LEGACY_BACKUP_NAME.test(value.name)) throw new ConnectorError('invalid-data');
  if (value.size > GITHUB_TRANSPORT_MAX_BYTES) throw new ConnectorError('too-large');
  return {
    id: value.id,
    name: value.name,
    size: value.size,
    ...(createdAt && { createdAt }),
    ...(isUnencryptedBackup(value.name) && { unencrypted: true }),
  };
}
export class GitHubStorageConnector implements StorageConnector {
  private readonly params: Record<string, string>;
  constructor(connection: Extract<StorageConnection, { provider: 'github' }>) {
    if (
      connection.provider !== 'github' ||
      !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(connection.owner) ||
      connection.owner.includes('--') ||
      !/^[A-Za-z0-9._-]{1,100}$/.test(connection.repository) ||
      ['.', '..'].includes(connection.repository)
    )
      throw new ConnectorError('configuration');
    this.params = { owner: connection.owner, repository: connection.repository };
  }
  async checkConnection(signal?: AbortSignal): Promise<void> {
    await githubJson('check', this.params, signal);
  }
  async listBackups(signal?: AbortSignal): Promise<BackupEntry[]> {
    const value = await githubJson('list', this.params, signal);
    if (!Array.isArray(value.backups) || value.backups.length >= 1000)
      throw new ConnectorError('invalid-data');
    const entries = value.backups.map(entry);
    if (new Set(entries.map((item) => item.id)).size !== entries.length)
      throw new ConnectorError('invalid-data');
    return entries;
  }
  async uploadBackup(
    data: Uint8Array,
    signal?: AbortSignal,
    unencrypted = false,
  ): Promise<BackupEntry> {
    if (data.length <= 0) throw new ConnectorError('invalid-data');
    if (data.length > GITHUB_TRANSPORT_MAX_BYTES) throw new ConnectorError('too-large');
    const params = unencrypted ? { ...this.params, protection: 'none' } : this.params;
    const bytes = await githubRequest('upload', params, signal, data);
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new ConnectorError('invalid-data');
    }
    if (!value || typeof value !== 'object' || !('backup' in value))
      throw new ConnectorError('invalid-data');
    const result = entry(value.backup);
    if (result.size !== data.length || !!result.unencrypted !== unencrypted)
      throw new ConnectorError('invalid-data');
    return result;
  }
  async downloadBackup(backup: BackupEntry, signal?: AbortSignal): Promise<Uint8Array> {
    const expected = entry(backup);
    const bytes = await githubRequest(
      'download',
      { ...this.params, id: expected.id, size: String(expected.size) },
      signal,
    );
    if (bytes.length !== expected.size) throw new ConnectorError('invalid-data');
    return bytes;
  }
}
