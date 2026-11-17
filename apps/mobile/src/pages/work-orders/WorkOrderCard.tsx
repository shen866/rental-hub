import {
  workOrderStatusLabels,
  workOrderTypeLabels,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { Button } from 'antd-mobile';
import { Link } from 'react-router-dom';
import EntityCard from '../../components/EntityCard';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import recordStyles from '../../styles/record.module.css';
import styles from './WorkOrderCard.module.css';

/** 卡片突出工单事项和状态，并按类型展示施工期或完工费用。 */
export default function WorkOrderCard({
  order,
  canViewBills,
  canViewExpenses,
  onOpen,
  onOpenExpense,
}: {
  order: WorkOrderDto;
  canViewBills: boolean;
  canViewExpenses: boolean;
  onOpen: () => void;
  onOpenExpense: () => void;
}) {
  const renovation = order.type === 'RENOVATION';
  const location = renovation
    ? `${order.rooms.length} 间房`
    : order.rooms[0]?.roomNo;
  const details = renovation
    ? `施工期：${formatDate(order.startDate)} 至 ${formatDate(order.endDate)}`
    : [
        order.assignee && `执行人：${order.assignee}`,
        formatDateTime(order.createdAt),
      ]
        .filter(Boolean)
        .join(' · ');
  return (
    <EntityCard
      compact
      title={order.description}
      subtitle={[
        workOrderTypeLabels[order.type],
        order.apartment.name,
        location,
      ]
        .filter(Boolean)
        .join(' · ')}
      status={
        <StatusTag
          status={order.status}
          label={workOrderStatusLabels[order.status]}
        />
      }
      ariaLabel={`查看工单：${order.description}`}
      opensDialog
      onClick={onOpen}
    >
      <div>
        <div className={recordStyles.recordRowDescription}>{details}</div>
        {!renovation && order.status === 'COMPLETED' && (
          <div
            className={`${recordStyles.recordRowDescription} ${styles.costLine}`}
          >
            <span>
              费用 {formatMoney(order.cost)}
              {order.cost > 0 &&
                ` · ${order.costBearer === 'TENANT' ? '租客' : '经营方'}承担`}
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
              <Button
                className={styles.costLink}
                fill="none"
                size="mini"
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenExpense();
                }}
              >
                应付费用
              </Button>
            )}
          </div>
        )}
      </div>
    </EntityCard>
  );
}
