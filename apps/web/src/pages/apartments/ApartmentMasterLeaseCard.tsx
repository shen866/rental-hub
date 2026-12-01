import { RightOutline } from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import type { MasterLease } from '@rental-hub/api-client';
import DescriptionList from '../../components/DescriptionList';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import { masterLeaseStatusLabels, rentCycleLabels } from '../../lib/labels';
import styles from './ApartmentMasterLeaseCard.module.css';

/** 汇总一份合同的期限和约定金额，整张卡片链接到对应合同。 */
export default function ApartmentMasterLeaseCard({
  lease,
  isCurrent,
}: {
  lease: MasterLease;
  isCurrent: boolean;
}) {
  return (
    <Link className={styles.card} to={`/master-leases/${lease.id}`}>
      <div className={styles.heading}>
        <h2>{isCurrent ? '当前合同' : '历史合同'}</h2>
        <StatusTag
          status={lease.isTerminating ? 'TERMINATING' : lease.status}
          label={
            lease.isTerminating
              ? '清退中'
              : masterLeaseStatusLabels[lease.status]
          }
        />
        <RightOutline className={styles.chevron} aria-hidden="true" />
      </div>
      <p className={styles.period}>
        {formatDate(lease.startDate)} 至 {formatDate(lease.endDate)}
      </p>
      <div className={styles.amounts}>
        <div>
          <span>每期租金 · {rentCycleLabels[lease.rentCycle]}</span>
          <strong>{formatMoney(lease.rentAmount)}</strong>
        </div>
        <div>
          <span>付房东押金</span>
          <strong>{formatMoney(lease.depositAmount)}</strong>
        </div>
      </div>
      <DescriptionList
        items={[
          { label: '房东', value: lease.landlord?.name ?? '—' },
          { label: '付款日', value: `每月 ${lease.paymentDay} 日` },
          ...(lease.rentStartDate &&
          formatDate(lease.rentStartDate) !== formatDate(lease.startDate)
            ? [{ label: '起收租日期', value: formatDate(lease.rentStartDate) }]
            : []),
        ]}
      />
    </Link>
  );
}
