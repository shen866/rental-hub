import type { WorkOrder } from '@rental-hub/api-client';
import { Link } from 'react-router-dom';
import EntityCard from '../../components/EntityCard';
import StatusTag from '../../components/StatusTag';
import { formatDateTime, formatMoney } from '../../lib/format';
import recordStyles from '../../styles/record.module.css';
import styles from './WorkOrderCard.module.css';

const statusLabels: Record<string, string> = {
  REPORTED: '待派单',
  ASSIGNED: '待完工',
  COMPLETED: '已完工',
  CANCELLED: '已取消',
};

/** 在费用信息旁展示关联账单入口，点卡片仍可打开工单操作。 */
export default function WorkOrderCard({
  order,
  canViewBills,
  canViewExpenses,
  onOpen,
}: {
  order: WorkOrder;
  canViewBills: boolean;
  canViewExpenses: boolean;
  onOpen: () => void;
}) {
  return (
    <EntityCard
      compact
      title={`${order.room.apartment?.name ?? ''} · ${order.room.roomNo}`}
      subtitle={`${order.type === 'REPAIR' ? '维修' : '保洁'} · ${order.description}`}
      status={
        <StatusTag
          status={order.status}
          label={statusLabels[order.status] ?? order.status}
        />
      }
      ariaLabel={`工单 ${order.description}`}
      opensDialog
      onClick={onOpen}
    >
      <div>
        <div className={recordStyles.recordRowDescription}>
          {order.assignee ? `执行人：${order.assignee} · ` : ''}
          {formatDateTime(order.createdAt)}
        </div>
        {order.status === 'COMPLETED' && (
          <div
            className={`${recordStyles.recordRowDescription} ${styles.costLine}`}
          >
            <span>
              费用 {formatMoney(order.cost)} · 承担方{' '}
              {order.costBearer === 'TENANT' ? '租客' : '经营方'}
            </span>
            {order.billId && canViewBills && (
              <Link
                className={styles.costLink}
                to={`/bills?billId=${order.billId}`}
                onClick={(event) => event.stopPropagation()}
              >
                应收账单
              </Link>
            )}
            {order.expenseId && canViewExpenses && (
              <Link
                className={styles.costLink}
                to={`/expenses?expenseId=${order.expenseId}`}
                onClick={(event) => event.stopPropagation()}
              >
                应付费用
              </Link>
            )}
          </div>
        )}
      </div>
    </EntityCard>
  );
}
