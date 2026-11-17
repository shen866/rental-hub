import { Button, Popconfirm, Space, Tag, Typography } from 'antd';
import {
  getWorkOrderAction,
  workOrderActions,
  workOrderStatusLabels,
  workOrderTypeLabels,
  type WorkOrderAction,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { ResizableTable, type ResizableColumnType } from '../../components';
import { formatAmount, formatDate, formatDateTime } from '../../lib/format';

const statusColors: Partial<Record<WorkOrderDto['status'], string>> = {
  REPORTED: 'gold',
  ASSIGNED: 'blue',
  PLANNED: 'gold',
  IN_PROGRESS: 'blue',
  COMPLETED: 'green',
};

/** 统一陈列工单，按类型展示施工期或执行人，按状态展示可执行动作。 */
export default function WorkOrderTable({
  orders,
  page,
  pageSize,
  total,
  loading,
  pending,
  canManage,
  canViewBills,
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
  canViewBills: boolean;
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
            {workOrderTypeLabels[order.type]} ·{' '}
            {formatDateTime(order.createdAt)}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: '位置',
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
              {order.type === 'RENOVATION' && `${order.rooms.length} 间 · `}
              {roomNos}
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
      key: 'schedule',
      width: 200,
      render: (_, order) => (
        <Space orientation="vertical" size={2}>
          {order.type === 'RENOVATION' && (
            <Typography.Text>
              {formatDate(order.startDate)} 至 {formatDate(order.endDate)}
            </Typography.Text>
          )}
          {order.assignee ? (
            <Typography.Text type="secondary">{order.assignee}</Typography.Text>
          ) : (
            order.type !== 'RENOVATION' && (
              <Typography.Text type="secondary">未指派</Typography.Text>
            )
          )}
        </Space>
      ),
    },
    {
      title: '完工费用',
      key: 'cost',
      width: 126,
      render: (_, order) =>
        order.status === 'COMPLETED' && order.type !== 'RENOVATION' ? (
          <Space orientation="vertical" size={2}>
            <Typography.Text>{formatAmount(order.cost)}</Typography.Text>
            {order.cost > 0 && (
              <Typography.Text type="secondary">
                {order.costBearer === 'TENANT' ? '租客承担' : '经营方承担'}
              </Typography.Text>
            )}
          </Space>
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 164,
      render: (_, order) => {
        const action = canManage ? getWorkOrderAction(order.status) : undefined;
        const direct =
          action === 'start' ||
          (action === 'complete' && order.type === 'RENOVATION');
        return (
          <Space size={2} wrap>
            {action &&
              (direct ? (
                <Popconfirm
                  title={workOrderActions[action]}
                  description={
                    action === 'start'
                      ? '施工期间，相关房间不可新签重叠租期。'
                      : '完工后解除这些房间的施工限制。'
                  }
                  onConfirm={() => onAction(action, order)}
                >
                  <Button type="link" size="small" disabled={pending}>
                    {workOrderActions[action]}
                  </Button>
                </Popconfirm>
              ) : (
                <Button
                  type="link"
                  size="small"
                  disabled={pending}
                  onClick={() => onAction(action, order)}
                >
                  {workOrderActions[action]}
                </Button>
              ))}
            {action && (
              <Popconfirm
                title="确认取消该工单？"
                onConfirm={() => onAction('cancel', order)}
              >
                <Button type="link" size="small" danger disabled={pending}>
                  取消
                </Button>
              </Popconfirm>
            )}
            {order.billId && canViewBills && (
              <Button type="link" size="small" href={`/bills/${order.billId}`}>
                查看应收
              </Button>
            )}
            {order.expenseId && canViewExpenses && (
              <Button
                type="link"
                size="small"
                href={`/expenses?expenseId=${order.expenseId}`}
              >
                查看应付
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
