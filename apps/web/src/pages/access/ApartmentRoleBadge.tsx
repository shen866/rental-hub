import type { ApartmentChoiceDto } from '@rental-hub/api-client';
import styles from './ApartmentRoleBadge.module.css';

/** 所有者也持有管理员岗位，优先按所有权标识，避免自定义同名岗位冒用预设颜色。 */
function roleTone({ isOwner, systemRole, roleCode }: ApartmentChoiceDto) {
  if (isOwner) return 'bg-surface-warning text-status-warning';
  if (systemRole) {
    if (roleCode === 'administrator') return 'bg-surface-info text-brand-ink';
    if (roleCode === 'operator')
      return 'bg-surface-success text-status-success';
    if (roleCode === 'partner') return styles.partner;
  }
  return 'bg-page text-muted';
}

/** 公寓列表与运营面板共用身份标记。 */
export default function ApartmentRoleBadge({
  choice,
}: {
  choice: ApartmentChoiceDto;
}) {
  return (
    <span
      className={
        'max-w-2/5 shrink-0 truncate rounded-sm px-1.5 py-0.5 text-ui-meta ' +
        roleTone(choice)
      }
    >
      {choice.role}
    </span>
  );
}
