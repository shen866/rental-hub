import type { MasterLease } from '@rental-hub/api-client';
import {
  BillOutline,
  CalendarOutline,
  PayCircleOutline,
} from 'antd-mobile-icons';
import { formatDate, formatMoney } from '../../lib/format';
import { masterLeaseStatusLabels, rentCycleLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';
import styles from './ApartmentContractSummary.module.css';

/** 卡片底部的贯通合同信息带，集中呈现状态、期限与租金。 */
export default function ApartmentContractSummary({
  masterLease,
}: {
  masterLease?: MasterLease | null;
}) {
  if (masterLease === undefined) return null;
  if (!masterLease) {
    return (
      <footer className={styles.emptyContract}>
        <BillOutline aria-hidden="true" />
        <span>尚未录入拿房合同</span>
      </footer>
    );
  }

  const status = masterLease.isTerminating
    ? '清退中'
    : (masterLeaseStatusLabels[masterLease.status] ?? masterLease.status);
  const statusKey = masterLease.isTerminating
    ? 'TERMINATING'
    : masterLease.status;
  const rentCycle =
    rentCycleLabels[masterLease.rentCycle] ?? masterLease.rentCycle;
  return (
    <footer className={styles.contractStrip} aria-label="拿房合同摘要">
      <div className={styles.contractItem}>
        <span className={styles.contractLabel}>
          <BillOutline aria-hidden="true" /> 拿房合同
        </span>
        <strong
          className={styles.contractStatus}
          style={{ color: mobileStatusColor(statusKey) }}
        >
          <i />
          {status}
        </strong>
      </div>
      <div className={styles.contractItem}>
        <span className={styles.contractLabel}>
          <CalendarOutline aria-hidden="true" /> 合同到期
        </span>
        <strong>{formatDate(masterLease.endDate)}</strong>
      </div>
      <div className={styles.contractItem}>
        <span className={styles.contractLabel}>
          <PayCircleOutline aria-hidden="true" /> 每期租金 · {rentCycle}
        </span>
        <strong>{formatMoney(masterLease.rentAmount)}</strong>
      </div>
    </footer>
  );
}
