import { useParams } from 'react-router-dom';
import { Tag } from 'antd-mobile';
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
import ActionCard from '../../components/ActionCard';
import { mobileStatusColor } from '../../lib/status-color';
import { formatDateTime } from '../../lib/format';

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
  const { scopeId } = useParams();
  const Icon = orderIcons[order.type];

  return (
    <ActionCard
      className="inline-full overflow-hidden card-frame"
      aria-label={`查看工单：${order.description}`}
      aria-haspopup="dialog"
      onView={onOpen}
    >
      <article>
        <header className="flex items-start gap-2">
          <span className="record-icon">
            <Icon aria-hidden="true" />
          </span>
          <div className="record-identity">
            <h3>{order.description}</h3>
            <p>
              {workOrderTypeLabels[order.type]} ·{' '}
              {scopeId
                ? order.rooms.length
                  ? order.rooms
                      .slice(0, 3)
                      .map((room) => room.roomNo)
                      .join('、') +
                    (order.rooms.length > 3
                      ? ' 等 ' + order.rooms.length + ' 间'
                      : '')
                  : '未指定房间'
                : order.apartment.name + ' · ' + order.rooms.length + ' 间房'}
              {order.affectsRental && (
                <Tag
                  className="ms-1 status-tag"
                  color="var(--status-warning)"
                  fill="outline"
                >
                  影响出租
                </Tag>
              )}
            </p>
          </div>
          <div className="flex flex-none items-center gap-1 text-muted">
            <Tag
              className="status-tag"
              color={mobileStatusColor(order.status)}
              fill="outline"
            >
              {workOrderStatusLabels[order.status] ?? order.status}
            </Tag>
            <RightOutline aria-hidden="true" />
          </div>
        </header>
        <div
          className="meta-text grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 mbs-3
          pt-2 [border-top:1px_solid_var(--line)] [&>:last-child]:text-right lg:grid-cols-[1fr] lg:gap-1
          lg:[&>:last-child]:text-start"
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
    </ActionCard>
  );
}
