import { Button, Card, Tag } from 'antd-mobile';
import { DownOutline, UpOutline } from 'antd-mobile-icons';
import { useId, useState } from 'react';
import type { LeaseBillGroupDto } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import { formatDate, formatMoney } from '../../lib/format';
import BillCard from './BillCard';
import statusStyles from '../../styles/status-tag.module.css';
import styles from './BillGroups.module.css';

/** 按房间和租客展示未结账单，可展开逐笔查看、转发账单或登记收款。 */
export default function LeaseBillGroupCard({
  group,
  onShare,
  onCollect,
}: {
  group: LeaseBillGroupDto;
  onShare?: (group: LeaseBillGroupDto) => Promise<void>;
  onCollect?: (group: LeaseBillGroupDto) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  return (
    <Card className={styles.card}>
      <header className={styles.heading}>
        <div>
          <h3>
            {group.apartmentName} {group.roomNo}
          </h3>
          <p>
            租客：{group.tenantName ?? '未填写'} · {group.unsettled.length}{' '}
            张未结账单
          </p>
        </div>
        {group.hasOverdue && (
          <Tag
            className={statusStyles.statusTag}
            fill="outline"
            color={mobileStatusColor('OVERDUE')}
          >
            逾期 {group.maxOverdueDays} 天
          </Tag>
        )}
      </header>
      <dl className={styles.metrics}>
        <div>
          <dt>待收</dt>
          <dd>{formatMoney(group.totalRemaining)}</dd>
        </div>
        <div>
          <dt>可收</dt>
          <dd>{formatMoney(group.collectibleRemaining)}</dd>
        </div>
        <div>
          <dt>最早应收日期</dt>
          <dd>
            {group.earliestDueDate ? formatDate(group.earliestDueDate) : '—'}
          </dd>
        </div>
      </dl>
      {group.pendingCount > 0 && (
        <p className={styles.note}>
          {group.pendingCount} 张待抄表，暂不计入可收金额
        </p>
      )}
      <div className={styles.footer}>
        <Button
          size="small"
          fill="none"
          color="primary"
          aria-expanded={expanded}
          aria-controls={detailId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? '收起明细' : '查看明细'}{' '}
          {expanded ? <UpOutline /> : <DownOutline />}
        </Button>
        <div className={styles.actions}>
          {onShare && (
            <Button
              size="small"
              fill="outline"
              color="primary"
              disabled={
                group.pendingCount > 0 || group.collectibleRemaining <= 0
              }
              onClick={() => void onShare(group)}
            >
              转发收款
            </Button>
          )}
          {onCollect && group.collectibleRemaining > 0 && (
            <Button
              size="small"
              color="primary"
              onClick={() => onCollect(group)}
            >
              账单收款
            </Button>
          )}
        </div>
      </div>
      <div id={detailId} hidden={!expanded}>
        {expanded && (
          <div className={styles.details}>
            {group.unsettled.map((bill) => (
              <BillCard key={bill.id} bill={bill} />
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
