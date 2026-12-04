export const LEGACY_BACKUP_NAME: RegExp;
export function isBackupTimestamp(value: unknown): value is string;
export function githubBackupTimestamp(name: string): string | undefined;
