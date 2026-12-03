import RecordActions from '../../components/RecordActions';
import type { LeaseCharge } from '@rental-hub/api-client';
import { formatDate, formatMoney, today } from '../../lib/format';
import recordStyles from '../../styles/record.module.css';

/** 关联费用连续列表项，调价和停用通过滑动菜单执行。 */
export default function LeaseChargeListItem({
  charge,
  canManage,
  canAdjust,
  onEdit,
  onStop,
}: {
  charge: LeaseCharge;
  canManage: boolean;
  canAdjust: boolean;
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
                text: charge.startDate > today() ? '取消预约或停用' : '停用',
                color: 'danger',
                onClick: onStop,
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
              {formatDate(charge.startDate)}{' '}
              {charge.startDate > today() ? '计划开通' : '开通'}
              {charge.prepaidThrough &&
                ` · 原账单已覆盖至 ${formatDate(charge.prepaidThrough)}`}
              {charge.stopDate &&
                (charge.stopDate < charge.startDate
                  ? ' · 已取消开通'
                  : ` · ${formatDate(charge.stopDate)} ${charge.stopDate > today() ? '计划停用' : '停用'}`)}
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
