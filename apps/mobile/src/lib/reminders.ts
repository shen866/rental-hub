import type { ReminderItemDto } from '@rental-hub/api-client';
import type { AuthUserDto } from '@rental-hub/api-client';
import { hasPermission } from './permissions';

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
    LONG_VACANCY: 'apartment:view',
    METER_READING: 'bill:view',
    CHECKOUT_PENDING: 'lease:view',
  }[reminder.type];
  return Boolean(requiredPermission && hasPermission(user, requiredPermission));
}
