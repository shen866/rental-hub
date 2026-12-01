import type { ReminderItemDto } from '@rental-hub/api-client';
import type { AuthUserDto } from '@rental-hub/api-client';
import { hasPermission } from '../../lib/permissions';

/** 只展示当前用户可打开目标页面的提醒。 */
export function canOpenReminder(
  reminder: ReminderItemDto,
  user: AuthUserDto | null,
) {
  const requiredPermission = {
    FIRST_PAYMENT: 'lease:view',
    OVERDUE: 'bill:view',
    LEASE_EXPIRING: 'lease:view',
    MASTER_EXPIRING: 'master_lease:view',
    LONG_VACANCY: 'room:view',
    METER_READING: 'bill:view',
    CHECKOUT_PENDING: 'lease:view',
  }[reminder.type];
  return Boolean(requiredPermission && hasPermission(user, requiredPermission));
}

export function canViewReminders(user: AuthUserDto | null) {
  return ['lease:view', 'bill:view', 'master_lease:view', 'room:view'].some(
    (code) => hasPermission(user, code),
  );
}

export function reminderPath(reminder: ReminderItemDto) {
  return reminder.type === 'LONG_VACANCY' &&
    typeof reminder.metadata?.roomId === 'string'
    ? `/rooms/${reminder.metadata.roomId}`
    : reminder.path;
}
