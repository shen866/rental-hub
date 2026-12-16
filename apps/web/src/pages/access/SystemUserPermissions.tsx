import type { SystemRolesDto } from '@rental-hub/api-client';
import SystemPermissionLabel from './SystemPermissionLabel';

/** 每项权限只出现一次，保留所有授予这项权限的角色。 */
export default function SystemUserPermissions({
  catalog,
  roles,
}: SystemRolesDto) {
  const permissions = catalog.filter((p) =>
    roles.some((role) => role.permissions.includes(p.key)),
  );
  return (
    <div className="continuous-list card-frame bg-surface" aria-live="polite">
      {!permissions.length && (
        <p className="continuous-list-padded m-0 text-muted">暂无系统权限</p>
      )}
      {permissions.map((permission) => (
        <div
          key={permission.key}
          className="continuous-list-row continuous-list-padded flex flex-wrap items-baseline gap-x-3 gap-y-1"
        >
          <SystemPermissionLabel permission={permission} />
          <span className="ms-auto text-ui-meta text-muted [overflow-wrap:anywhere]">
            {roles
              .filter((role) => role.permissions.includes(permission.key))
              .map((role) => role.name)
              .join('、')}
          </span>
        </div>
      ))}
    </div>
  );
}
