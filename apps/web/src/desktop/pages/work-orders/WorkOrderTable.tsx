import { Button, Popconfirm, Space, Tag, Typography } from 'antd';
import {
  canTransferWorkOrder,
  getWorkOrderAction,
  workOrderActions,
  workOrderStatusLabels,
  workOrderTypeLabels,
  type WorkOrderAction,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { ResizableTable, type ResizableColumnType } from '../../components';
import { formatAmount, formatDateTime } from '../../lib/format';

const statusColors: Partial<Record<WorkOrderDto['status'], string>> = {
  IN_PROGRESS: 'blue',
  PENDING_ACCEPTANCE: 'gold',
  COMPLETED: 'green',
};

/** 按统一状态展示执行、验收和负责人流转操作。 */
export default function WorkOrderTable({
  orders,
  page,
  pageSize,
  total,
  loading,
  pending,
  canManage,
  canAccept,
  canViewExpenses,
  onPage,
  onAction,
}: {
  orders: WorkOrderDto[];
  page: number;
  pageSize: number;
  total: number;
  loading: boolean;
  pending: boolean;
  canManage: boolean;
  canAccept: boolean;
  canViewExpenses: boolean;
  onPage: (page: number, size: number) => void;
  onAction: (action: WorkOrderAction, order: WorkOrderDto) => void;
}) {
  const columns: ResizableColumnType<WorkOrderDto>[] = [
    {
      title: '工单事项',
      key: 'description',
      width: 240,
      render: (_, order) => (
        <Space orientation="vertical" size={2} style={{ maxWidth: '100%' }}>
          <Typography.Text
            strong
            ellipsis={{ tooltip: order.description }}
            style={{ maxWidth: '100%' }}
          >
            {order.description}
          </Typography.Text>
          <Typography.Text type="secondary">
            {workOrderTypeLabels[order.type]} ·{formatDateTime(order.createdAt)}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: '影响范围',
      key: 'location',
      width: 200,
      render: (_, order) => {
        const roomNos = order.rooms.map(({ roomNo }) => roomNo).join('、');
        return (
          <Space orientation="vertical" size={2} style={{ maxWidth: '100%' }}>
            <Typography.Text>{order.apartment.name}</Typography.Text>
            <Typography.Text
              type="secondary"
              ellipsis={{ tooltip: roomNos }}
              style={{ maxWidth: '100%' }}
            >
              {order.rooms.length} 间 · {roomNos}
            </Typography.Text>
          </Space>
        );
      },
    },
    {
      title: '状态',
      key: 'status',
      width: 104,
      render: (_, order) => (
        <Tag color={statusColors[order.status]}>
          {workOrderStatusLabels[order.status]}
        </Tag>
      ),
    },
    {
      title: '执行信息',
      key: 'execution',
      width: 230,
      render: (_, order) => (
        <Space orientation="vertical" size={2}>
          <Typography.Text>
            负责人：{order.assignee ?? '未指派'}
          </Typography.Text>
          <Typography.Text type="secondary">
            预期完成：{formatDateTime(order.expectedCompletionAt)}
          </Typography.Text>
          {order.affectsRental && <Tag color="warning">影响出租</Tag>}
          {order.status === 'PENDING_ACCEPTANCE' && (
            <Typography.Text type="secondary">
              验收负责人：{order.createdByName}
            </Typography.Text>
          )}
        </Space>
      ),
    },
    {
      title: '工单支出',
      key: 'cost',
      width: 126,
      render: (_, order) =>
        order.status !== 'IN_PROGRESS' ? (
          <Typography.Text>{formatAmount(order.cost)}</Typography.Text>
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 224,
      render: (_, order) => {
        const action = (
          order.status === 'PENDING_ACCEPTANCE' ? canAccept : canManage
        )
          ? getWorkOrderAction(order.status)
          : undefined;
        return (
          <Space size={2} wrap>
            {action === 'accept' ? (
              <Popconfirm
                title="确认验收通过？"
                onConfirm={() => onAction(action, order)}
              >
                <Button type="link" size="small" disabled={pending}>
                  {workOrderActions[action]}
                </Button>
              </Popconfirm>
            ) : (
              action && (
                <Button
                  type="link"
                  size="small"
                  disabled={pending}
                  onClick={() => onAction(action, order)}
                >
                  {workOrderActions[action]}
                </Button>
              )
            )}
            {canManage && canTransferWorkOrder(order.status) && (
              <Button
                type="link"
                size="small"
                disabled={pending}
                onClick={() => onAction('transfer', order)}
              >
                流转负责人
              </Button>
            )}
            {order.expenseId && canViewExpenses && (
              <Button
                type="link"
                size="small"
                href={`/expenses?expenseId=${order.expenseId}`}
              >
                查看支出
              </Button>
            )}
          </Space>
        );
      },
    },
  ];
  return (
    <ResizableTable
      rowKey="id"
      loading={loading}
      columns={columns}
      dataSource={orders}
      locale={{ emptyText: '没有符合条件的工单' }}
      pagination={{
        current: page,
        pageSize,
        total,
        onChange: onPage,
        showSizeChanger: true,
        showTotal: (count) => `共 ${count} 张工单`,
      }}
      scroll={{ x: 'max-content' }}
    />
  );
}
