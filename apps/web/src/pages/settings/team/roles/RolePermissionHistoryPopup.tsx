import { Popup } from 'antd-mobile';
import { useRolesControllerPermissionHistory } from '@rental-hub/api-client';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import { formatDateTime } from '../../../../lib/format';

export default function RolePermissionHistoryPopup({
  roleId,
  visible,
  onClose,
}: {
  roleId: string;
  visible: boolean;
  onClose: () => void;
}) {
  const query = useRolesControllerPermissionHistory(roleId, {
    query: { enabled: visible && Boolean(roleId) },
  });
  const history = query.data?.data ?? [];

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName="bottom-sheet scope-popup-bottom-sheet-body-list [--sheet-height:75dvh]"
      showCloseButton
      destroyOnClose
    >
      <div
        className="[--form-popup-gutter:var(--space-16)] max-h-[inherit]
        [padding:0_var(--form-popup-gutter)_calc(var(--space-24)_+_env(safe-area-inset-bottom,0px))]
        overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]
        [.scope-popup-bottom-sheet-body-list_&]:h-full"
      >
        <h2
          className="sticky top-0 z-2 [padding:var(--space-20)_40px_var(--space-12)_0] bg-surface text-ui-title
          font-semibold leading-ui-heading"
        >
          权限变更历史
        </h2>
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!history.length}
          onRetry={() => void query.refetch()}
        >
          <div className="flex flex-col gap-0">
            {history.map((entry) => (
              <div
                className="min-h-12 py-4 px-0 [border-top:1px_solid_var(--line)] first:border-t-0 first:pt-0"
                key={entry.id}
              >
                <div className="text-ui-body leading-ui-body font-semibold">
                  {entry.reason}
                </div>
                <p className="text-muted text-ui-meta leading-ui-body mt-1">
                  {formatDateTime(entry.createdAt)}
                </p>
                <p className="text-muted text-ui-meta leading-ui-body mt-1">
                  变更前：{entry.before.join('、') || '无权限'}
                </p>
                <p className="text-muted text-ui-meta leading-ui-body mt-1">
                  变更后：{entry.after.join('、') || '无权限'}
                </p>
              </div>
            ))}
          </div>
        </AsyncContent>
      </div>
    </Popup>
  );
}
