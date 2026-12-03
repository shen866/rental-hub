import { EnvironmentOutline, RightOutline } from 'antd-mobile-icons';
import type { ApartmentPeriodResultDto } from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import { formatMoney, formatPercent } from '../../lib/format';
import metricStyles from '../../styles/metric.module.css';
import styles from './ApartmentLedgerCard.module.css';

/** 公寓经营卡片聚合经营月份核心指标，并进入单公寓对账。 */
export default function ApartmentLedgerCard({
  row,
  name,
  period,
  onOpen,
}: {
  row: ApartmentPeriodResultDto;
  name: string;
  period: string;
  onOpen: () => void;
}) {
  return (
    <ActionCard
      className={styles.ledgerCard}
      bodyClassName={styles.cardBody}
      aria-label={`${name} ${period}经营明细`}
      aria-haspopup="dialog"
      onOpen={onOpen}
    >
      <article>
        <header className={styles.cardHeader}>
          <span className={styles.apartmentIcon}>
            <EnvironmentOutline aria-hidden="true" />
          </span>
          <div className={styles.apartmentIdentity}>
            <h3>{name}</h3>
            <p>
              {row.effectiveLeaseCount ?? 0} 份有效租约 · 已租
              {row.occupiedRoomCount ?? 0}/{row.totalRoomCount ?? 0} 间
            </p>
          </div>
          <RightOutline aria-hidden="true" />
        </header>
        <div className={styles.metrics}>
          {[
            { label: '应收', value: formatMoney(row.receivable) },
            { label: '应付', value: formatMoney(row.payable) },
            { label: '毛利', value: formatMoney(row.grossProfit) },
            { label: '出租率', value: formatPercent(row.occupancy) },
            {
              label: '空置成本',
              value:
                row.vacancyCost == null
                  ? '不可用'
                  : formatMoney(row.vacancyCost),
            },
          ].map(({ label, value }) => (
            <div className={metricStyles.metric} key={label}>
              <span className={metricStyles.metricLabel}>{label}</span>
              <strong className={metricStyles.metricValue}>{value}</strong>
            </div>
          ))}
        </div>
      </article>
    </ActionCard>
  );
}
