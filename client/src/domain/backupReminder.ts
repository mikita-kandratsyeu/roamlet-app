export const BACKUP_REMINDER_KEY = 'roamlet:library-backup-reminder:v1';
export const BACKUP_REMINDER_TOAST = 'library-backup-reminder';
/** Remind again a month after the last JSON or cloud backup. */
export const BACKUP_REMIND_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
/** Hide the reminder for two weeks after the user dismisses it. */
export const BACKUP_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

interface Reminder {
  savedAt?: number;
  dismissedAt?: number;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function read(): Reminder | null {
  try {
    const raw = localStorage.getItem(BACKUP_REMINDER_KEY);
    if (raw === null) return {};
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const savedAt = 'savedAt' in value ? value.savedAt : undefined;
    const dismissedAt = 'dismissedAt' in value ? value.dismissedAt : undefined;
    if (savedAt !== undefined && !finite(savedAt)) return null;
    if (dismissedAt !== undefined && !finite(dismissedAt)) return null;
    return {
      ...(savedAt !== undefined ? { savedAt } : {}),
      ...(dismissedAt !== undefined ? { dismissedAt } : {}),
    };
  } catch {
    return null;
  }
}

function write(record: Reminder) {
  try {
    localStorage.setItem(BACKUP_REMINDER_KEY, JSON.stringify(record));
  } catch {
    /* The reminder is optional when storage is blocked. */
  }
}

export function backupReminderDue(now = Date.now()): boolean {
  const record = read();
  if (!record) return false;
  const savedStale = record.savedAt === undefined || now - record.savedAt >= BACKUP_REMIND_AFTER_MS;
  const snoozed = record.dismissedAt !== undefined && now - record.dismissedAt < BACKUP_SNOOZE_MS;
  return savedStale && !snoozed;
}

export function markBackupSaved(now = Date.now()) {
  const record = read() ?? {};
  write({ ...record, savedAt: now });
}

export function snoozeBackupReminder(now = Date.now()) {
  const record = read() ?? {};
  write({ ...record, dismissedAt: now });
}
