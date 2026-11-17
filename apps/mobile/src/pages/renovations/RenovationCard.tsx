import { ActionSheet } from 'antd-mobile';
import type { Renovation } from '@rental-hub/api-client';
import EntityCard from '../../components/EntityCard';
import StatusTag from '../../components/StatusTag';
import { formatDate } from '../../lib/format';
import recordStyles from '../../styles/record.module.css';

export type RenovationAction = 'start' | 'complete' | 'cancel';

const statusLabels = {
  PLANNED: '待开工',
  IN_PROGRESS: '已开工',
  COMPLETED: '已完工',
  CANCELLED: '已取消',
};

/** 展示工程摘要，并按工程状态提供可用操作。 */
export default function RenovationCard({
  order,
  roomNumbers,
  onManage,
}: {
  order: Renovation;
  roomNumbers: ReadonlyMap<string, string>;
  onManage?: (action: RenovationAction) => void;
}) {
  const primaryAction =
    order.status === 'PLANNED'
      ? ({ key: 'start', text: '开工' } as const)
      : order.status === 'IN_PROGRESS'
        ? ({ key: 'complete', text: '登记完工' } as const)
        : undefined;
  const roomNames = order.roomIds.flatMap((id) => roomNumbers.get(id) ?? []);
  const roomSummary = `影响 ${order.roomIds.length} 间房`;

  /** 菜单收起后再执行操作，取消工程时可接着显示确认弹窗。 */
  const openActions = () => {
    if (!onManage || !primaryAction) return;
    let action: RenovationAction | undefined;
    ActionSheet.show({
      extra: order.title,
      cancelText: '返回',
      closeOnAction: true,
      actions: [
        primaryAction,
        { key: 'cancel', text: '取消工程', danger: true },
      ],
      onAction: ({ key }) => {
        action = key === 'cancel' ? key : primaryAction.key;
      },
      afterClose: () => {
        if (action) onManage(action);
      },
    });
  };

  return (
    <EntityCard
      compact
      title={order.title}
      subtitle={order.apartment?.name ?? '公寓'}
      status={
        <StatusTag status={order.status} label={statusLabels[order.status]} />
      }
      {...(onManage && primaryAction
        ? {
            opensDialog: true,
            ariaLabel: `${order.title}的工程操作`,
            onClick: openActions,
          }
        : { onClick: undefined })}
    >
      <div>
        <p className={recordStyles.recordRowDescription}>
          施工日期：{formatDate(order.startDate)} 至 {formatDate(order.endDate)}
        </p>
        <p className={recordStyles.recordRowDescription}>
          {roomSummary}
          {roomNames.length > 0 && ` · ${roomNames.join('、')}`}
        </p>
      </div>
    </EntityCard>
  );
}
