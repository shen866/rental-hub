import { Card, Tag } from 'antd-mobile';
import {
  AppstoreOutline,
  RightOutline,
  SetOutline,
  StarOutline,
} from 'antd-mobile-icons';
import {
  workOrderStatusLabels,
  workOrderTypeLabels,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import { formatDateTime } from '../../lib/format';
import statusStyles from '../../styles/status-tag.module.css';
import recordStyles from '../../styles/record.module.css';
import styles from './WorkOrderCard.module.css';

const orderIcons = {
  REPAIR: SetOutline,
  CLEANING: StarOutline,
  RENOVATION: AppstoreOutline,
};

/** 工单卡片按类型展示图标，并突出影响范围、负责人和完成时间。 */
export default function WorkOrderCard({
  order,
  onOpen,
}: {
  order: WorkOrderDto;
  onOpen: () => void;
}) {
  const Icon = orderIcons[order.type];

  return (
    <div
      className={styles.clickable}
      role="button"
      tabIndex={0}
      aria-label={`查看工单：${order.description}`}
      aria-haspopup="dialog"
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      <Card className={styles.workOrderCard} bodyClassName={styles.cardBody}>
        <article>
          <header className={styles.cardHeader}>
            <span className={styles.orderIcon}>
              <Icon aria-hidden="true" />
            </span>
            <div className={styles.orderIdentity}>
              <h3>{order.description}</h3>
              <p>
                {workOrderTypeLabels[order.type]} · {order.apartment.name} ·
                {order.rooms.length} 间房
                {order.affectsRental && (
                  <Tag
                    className={styles.rentalImpact}
                    color="warning"
                    fill="outline"
                  >
                    影响出租
                  </Tag>
                )}
              </p>
            </div>
            <div className={styles.headerSide}>
              <Tag
                className={statusStyles.statusTag}
                color={mobileStatusColor(order.status)}
                fill="outline"
              >
                {workOrderStatusLabels[order.status] ?? order.status}
              </Tag>
              <RightOutline aria-hidden="true" />
            </div>
          </header>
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
        </article>
      </Card>
    </div>
  );
}
