import RecordDetailOverlay from '../../../../components/RecordDetailOverlay';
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
    <RecordDetailOverlay
      label="权限变更历史"
      visible={visible}
      onClose={onClose}
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!history.length}
        onRetry={() => void query.refetch()}
      >
        <div className="continuous-list">
          {history.map((entry) => (
            <div
              className="continuous-list-row continuous-list-padded"
              key={entry.id}
            >
              <div className="record-title">{entry.reason}</div>
              <p className="meta-text mt-1">
                {formatDateTime(entry.createdAt)}
              </p>
              <p className="meta-text mt-1">
                变更前：{entry.before.join('、') || '无权限'}
              </p>
              <p className="meta-text mt-1">
                变更后：{entry.after.join('、') || '无权限'}
              </p>
            </div>
          ))}
        </div>
      </AsyncContent>
    </RecordDetailOverlay>
  );
}
