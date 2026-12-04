import { ActionSheet } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import type { LeaseCharge } from '@rental-hub/api-client';
import { formatDate, formatMoney, today } from '../../../../lib/format';
import styles from './LeaseChargesSection.module.css';
import recordStyles from '../../../../styles/record.module.css';

/** 展示合约外月费，在操作面板中列出当前可执行的调价和停用操作。 */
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
  const [actionsVisible, setActionsVisible] = useState(false);
  const planned = charge.startDate > today();
  const actions = [
    ...(canAdjust ? [{ key: 'edit', text: '调月费', onClick: onEdit }] : []),
    ...(canManage
      ? [
          {
            key: 'stop',
            text: planned ? '取消预约或停用' : '停用',
            danger: true,
            onClick: onStop,
          },
        ]
      : []),
  ];
  const canOpenActions = actions.length > 0;
  const details = (
    <>
      <span className={recordStyles.recordRowMain}>
        <span className={recordStyles.recordRowTitle}>{charge.name}</span>
        <span className={styles.monthlyFeeAmount}>
          <strong className={recordStyles.recordRowAmount}>
            {formatMoney(charge.monthlyAmount)} / 月
          </strong>
          {canOpenActions && (
            <RightOutline aria-hidden="true" className={styles.actionArrow} />
          )}
        </span>
      </span>
      <span className={recordStyles.recordRowDescription}>
        {formatDate(charge.startDate)} {planned ? '计划开通' : '开通'}
        {charge.prepaidThrough &&
          ` · 原账单已覆盖至 ${formatDate(charge.prepaidThrough)}`}
        {charge.stopDate &&
          (charge.stopDate < charge.startDate
            ? ' · 已取消开通'
            : ` · ${formatDate(charge.stopDate)} ${charge.stopDate > today() ? '计划停用' : '停用'}`)}
      </span>
      {charge.note && (
        <span className={recordStyles.recordRowDescription}>{charge.note}</span>
      )}
    </>
  );
  if (!canOpenActions)
    return <div className={styles.monthlyFeeDetails}>{details}</div>;
  return (
    <>
      <button
        type="button"
        className={styles.monthlyFeeDetails}
        aria-label={`${charge.name}，查看可用操作`}
        aria-haspopup="dialog"
        aria-expanded={actionsVisible}
        onClick={() => setActionsVisible(true)}
      >
        {details}
      </button>
      <ActionSheet
        visible={actionsVisible}
        extra={charge.name}
        actions={actions}
        cancelText="取消"
        closeOnAction
        onClose={() => setActionsVisible(false)}
      />
    </>
  );
}
