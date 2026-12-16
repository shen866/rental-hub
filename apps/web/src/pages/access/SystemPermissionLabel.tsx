import { Tag } from 'antd-mobile';
import type { SystemPermissionDto } from '@rental-hub/api-client';
import { sensitivePermissions } from './system-permissions';

/** 详情、编辑与提交核对使用同一组敏感权限标记。 */
export default function SystemPermissionLabel({
  permission,
}: {
  permission: SystemPermissionDto;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span>{permission.label}</span>
      {sensitivePermissions.has(permission.key) && (
        <Tag className="status-tag" color="var(--status-warning)">
          敏感
        </Tag>
      )}
    </span>
  );
}
