import type { PlatformUserDto } from '@rental-hub/api-client';

export const statusLabels = {
  active: '正常',
  pending: '待绑定',
  disabled: '已停用',
};
export const statusColors = {
  active: 'var(--status-success)',
  pending: 'var(--status-warning)',
  disabled: 'var(--status-error)',
};

export function userStatus(user: PlatformUserDto): keyof typeof statusLabels {
  return user.disabled ? 'disabled' : user.smsRegistered ? 'active' : 'pending';
}

export function canReceiveAdmin(
  user: PlatformUserDto,
  selfId: string | undefined,
) {
  return (
    !!selfId &&
    selfId !== user.id &&
    !user.grants.includes('admin') &&
    user.activated &&
    userStatus(user) === 'active'
  );
}
