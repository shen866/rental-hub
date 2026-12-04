import { Popup } from 'antd-mobile';
import { useRolesControllerPermissionHistory } from '@rental-hub/api-client';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import { formatDateTime } from '../../../../lib/format';
import popupStyles from '../../../../styles/popup.module.css';
import recordStyles from '../../../../styles/record.module.css';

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
      bodyClassName={`${popupStyles.bottomSheetBody} ${popupStyles.bottomSheetBodyList}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>权限变更历史</h2>
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!history.length}
          onRetry={() => void query.refetch()}
        >
          <div className={recordStyles.recordList}>
            {history.map((entry) => (
              <div className={recordStyles.recordRow} key={entry.id}>
                <div className={recordStyles.recordRowTitle}>
                  {entry.reason}
                </div>
                <p className={recordStyles.recordRowDescription}>
                  {formatDateTime(entry.createdAt)}
                </p>
                <p className={recordStyles.recordRowDescription}>
                  变更前：{entry.before.join('、') || '无权限'}
                </p>
                <p className={recordStyles.recordRowDescription}>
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
