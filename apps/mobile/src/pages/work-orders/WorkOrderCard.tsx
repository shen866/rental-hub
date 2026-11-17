import { Tag } from 'antd-mobile';
import {
  workOrderStatusLabels,
  workOrderTypeLabels,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import EntityCard from '../../components/EntityCard';
import StatusTag from '../../components/StatusTag';
import { formatDateTime } from '../../lib/format';
import recordStyles from '../../styles/record.module.css';
import styles from './WorkOrderCard.module.css';

const entityTypes = {
  REPAIR: 'workOrderRepair',
  CLEANING: 'workOrderCleaning',
  RENOVATION: 'workOrderRenovation',
} as const;

/** 卡片按类型展示图标，并突出影响范围、负责人和完成时间。 */
export default function WorkOrderCard({
  order,
  onOpen,
}: {
  order: WorkOrderDto;
  onOpen: () => void;
}) {
  return (
    <EntityCard
      compact
      entityType={entityTypes[order.type]}
      title={order.description}
      subtitle={
        <>
          {workOrderTypeLabels[order.type]} · {order.apartment.name} ·{' '}
          {order.rooms.length} 间房
          {order.affectsRental && (
            <Tag className={styles.rentalImpact} color="warning" fill="outline">
              影响出租
            </Tag>
          )}
        </>
      }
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
      <div
        className={`${recordStyles.recordRowDescription} ${styles.workOrderMeta}`}
      >
        <span>负责人：{order.assignee ?? '未指派'}</span>
        <span>
          {order.status === 'COMPLETED' ? '完成时间：' : '预期完成时间：'}
          {formatDateTime(
            order.status === 'COMPLETED'
              ? order.completedAt
              : order.expectedCompletionAt,
          )}
        </span>
      </div>
    </EntityCard>
  );
}
