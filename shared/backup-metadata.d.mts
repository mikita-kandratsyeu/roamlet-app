export const LEGACY_BACKUP_NAME: RegExp;
export const UNENCRYPTED_BACKUP_PREFIX: string;
export function isUnencryptedBackup(name: string): boolean;
export function isDriveBackupName(name: string): boolean;
export function isBackupTimestamp(value: unknown): value is string;
export function githubBackupTimestamp(name: string): string | undefined;
