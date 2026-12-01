import RecordActions from '../../components/RecordActions';
import { Dialog } from 'antd-mobile';
import type { LeaseCharge } from '@rental-hub/api-client';
import { formatDate, formatMoney } from '../../lib/format';
import recordStyles from '../../styles/record.module.css';

/** 关联费用连续列表项，调价和停用通过滑动菜单执行。 */
export default function LeaseChargeListItem({
  charge,
  canManage,
  canAdjust,
  stopping,
  onEdit,
  onStop,
}: {
  charge: LeaseCharge;
  canManage: boolean;
  canAdjust: boolean;
  stopping: boolean;
  onEdit: () => void;
  onStop: () => void;
}) {
  return (
    <RecordActions
      className={recordStyles.swipeRecord}
      rightActions={[
        ...(canAdjust
          ? [
              {
                key: 'edit',
                text: '调月费',
                color: 'primary',
                onClick: onEdit,
              },
            ]
          : []),
        ...(canManage
          ? [
              {
                key: 'stop',
                text: stopping ? '停用中' : '停用',
                color: 'danger',
                onClick: () => {
                  if (stopping) return;
                  void Dialog.confirm({
                    content: '今天停用，本月仍收整月，已收费用不退。确认停用？',
                  }).then((confirmed) => {
                    if (confirmed) onStop();
                  });
                },
              },
            ]
          : []),
      ]}
    >
      <div className={recordStyles.swipeRecordContent}>
        <div className={recordStyles.recordRowMain}>
          <div>
            <div className={recordStyles.recordRowTitle}>{charge.name}</div>
            <div className={recordStyles.recordRowDescription}>
              {formatDate(charge.startDate)} 开通
              {charge.stopDate ? ` · ${formatDate(charge.stopDate)} 停用` : ''}
            </div>
          </div>
          <strong className={recordStyles.recordRowAmount}>
            {formatMoney(charge.monthlyAmount)} / 月
          </strong>
        </div>
        {charge.note && (
          <p className={recordStyles.recordRowDescription}>{charge.note}</p>
        )}
      </div>
    </RecordActions>
  );
}
