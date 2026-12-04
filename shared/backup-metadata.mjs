export const LEGACY_BACKUP_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.roamlet$/;
export const UNENCRYPTED_BACKUP_PREFIX = 'plain_';

export function isUnencryptedBackup(name) {
  return name.startsWith(UNENCRYPTED_BACKUP_PREFIX);
}

export function isDriveBackupName(name) {
  return LEGACY_BACKUP_NAME.test(
    isUnencryptedBackup(name) ? name.slice(UNENCRYPTED_BACKUP_PREFIX.length) : name,
  );
}

export function isBackupTimestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value))
    return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

export function githubBackupTimestamp(name) {
  const datedName = isUnencryptedBackup(name) ? name.slice(UNENCRYPTED_BACKUP_PREFIX.length) : name;
  const match = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)\.(\d{3})Z_(.+)$/.exec(datedName);
  if (!match || !LEGACY_BACKUP_NAME.test(match[6])) return undefined;
  const timestamp = `${match[1]}T${match[2]}:${match[3]}:${match[4]}.${match[5]}Z`;
  return isBackupTimestamp(timestamp) ? timestamp : undefined;
}
