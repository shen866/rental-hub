import { Tag, Card } from 'antd-mobile';
import { BillOutline, RightOutline } from 'antd-mobile-icons';
import { billName, type LeaseBillGroupDto } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import { formatDate, formatMoney } from '../../lib/format';
import { billStatusLabels } from '../../lib/labels';
import { billPeriodLabel } from './bill-period';
import metricStyles from '../../styles/metric.module.css';
import statusStyles from '../../styles/status-tag.module.css';
import recordStyles from '../../styles/record.module.css';
import styles from './LeaseBillGroupCard.module.css';

/** 以租约为单位汇总未结账单，点击后提供转发和合并收款操作。 */
export default function LeaseBillGroupCard({
  group,
  onOpen,
}: {
  group: LeaseBillGroupDto;
  onOpen?: () => void;
}) {
  const card = (
    <Card className={styles.groupCard} bodyClassName={styles.groupCardBody}>
      <article>
        <header className={styles.groupHeader}>
          <span className={styles.groupIcon}>
            <BillOutline aria-hidden="true" />
          </span>
          <div className={styles.groupIdentity}>
            <h3>
              {group.apartmentName} · {group.roomNo}
            </h3>
            <p>
              {group.tenantName} · {group.unsettled.length} 张未结账单
            </p>
          </div>
          <div className={styles.groupSide}>
            {group.hasOverdue && (
              <Tag
                className={statusStyles.statusTag}
                color={mobileStatusColor('OVERDUE')}
                fill="outline"
              >{`逾期 ${group.maxOverdueDays} 天`}</Tag>
            )}
            {onOpen && <RightOutline aria-hidden="true" />}
          </div>
        </header>
        <div className={metricStyles.entityMetrics}>
          {[
            { label: '待收', value: formatMoney(group.totalRemaining) },
            { label: '可收', value: formatMoney(group.collectibleRemaining) },
            { label: '最早截止', value: formatDate(group.earliestDueDate) },
          ].map(({ label, value }) => (
            <div className={metricStyles.metric} key={label}>
              <span className={metricStyles.metricLabel}>{label}</span>
              <strong className={metricStyles.metricValue}>{value}</strong>
            </div>
          ))}
        </div>
        {group.pendingCount > 0 && (
          <p className={recordStyles.recordRowDescription}>
            {group.pendingCount} 张待抄表
          </p>
        )}
        <div className={recordStyles.recordList}>
          {group.unsettled.map((bill) => (
            <div className={recordStyles.recordRowDescription} key={bill.id}>
              {[billName(bill), billPeriodLabel(bill)]
                .filter(Boolean)
                .join(' · ')}
              ·
              <Tag
                className={statusStyles.statusTag}
                color={mobileStatusColor(bill.status)}
                fill="outline"
              >
                {billStatusLabels[bill.status] ?? bill.status}
              </Tag>
              ·
              {bill.confirmedAmount === null
                ? '待确认'
                : formatMoney(bill.confirmedAmount - bill.paidAmount)}
            </div>
          ))}
        </div>
      </article>
    </Card>
  );

  if (!onOpen) return card;

  return (
    <div
      className={styles.clickable}
      role="button"
      tabIndex={0}
      aria-label={`处理 ${group.apartmentName} ${group.roomNo} ${group.tenantName} 的未结账单`}
      aria-haspopup="dialog"
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      {card}
    </div>
  );
}
