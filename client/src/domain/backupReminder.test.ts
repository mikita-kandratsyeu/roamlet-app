import { afterEach, describe, expect, it } from 'vitest';
import {
  BACKUP_REMIND_AFTER_MS,
  BACKUP_REMINDER_KEY,
  BACKUP_SNOOZE_MS,
  backupReminderDue,
  markBackupSaved,
  snoozeBackupReminder,
} from './backupReminder';

afterEach(() => localStorage.removeItem(BACKUP_REMINDER_KEY));

describe('library backup reminder', () => {
  it('reminds until a backup is saved, then again after a month', () => {
    const now = Date.parse('2026-06-01T00:00:00Z');
    expect(backupReminderDue(now)).toBe(true);
    markBackupSaved(now);
    expect(backupReminderDue(now + BACKUP_REMIND_AFTER_MS - 1)).toBe(false);
    expect(backupReminderDue(now + BACKUP_REMIND_AFTER_MS)).toBe(true);
  });
  it('hides a dismissed reminder for two weeks and ignores corrupt storage', () => {
    const now = Date.parse('2026-06-01T00:00:00Z');
    snoozeBackupReminder(now);
    expect(backupReminderDue(now + BACKUP_SNOOZE_MS - 1)).toBe(false);
    expect(backupReminderDue(now + BACKUP_SNOOZE_MS)).toBe(true);
    localStorage.setItem(BACKUP_REMINDER_KEY, '{');
    expect(backupReminderDue(now)).toBe(false);
  });
});
