import { Popup } from 'antd-mobile';
import { useRolesControllerPermissionHistory } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import { formatDateTime } from '../../lib/format';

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
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">权限变更历史</h2>
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!history.length}
          onRetry={() => void query.refetch()}
        >
          <div className="entity-list">
            {history.map((entry) => (
              <EntityCard
                key={entry.id}
                title={entry.reason}
                subtitle={formatDateTime(entry.createdAt)}
              >
                <p className="record-row-description">
                  变更前：{entry.before.join('、') || '无权限'}
                </p>
                <p className="record-row-description">
                  变更后：{entry.after.join('、') || '无权限'}
                </p>
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
      </div>
    </Popup>
  );
}
