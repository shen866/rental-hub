import { App, Button, Card, Popconfirm, Space, Table, Tag } from 'antd';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useRenovationsControllerList,
  useRenovationsControllerStart,
  useRenovationsControllerComplete,
  useRenovationsControllerCancel,
  useRoomsControllerListOptions,
  type Renovation,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { formatDate } from '../../lib/format';
import RenovationCreateModal from './RenovationCreateModal';

const labels = {
  PLANNED: '待开工',
  IN_PROGRESS: '已开工',
  COMPLETED: '已完工',
  CANCELLED: '已取消',
};

/** 装修工程列表与开工、完工、取消操作。 */
export default function RenovationsPanel() {
  const [creating, setCreating] = useState(false);
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const query = useRenovationsControllerList();
  const rooms = useRoomsControllerListOptions({ pageSize: 1000 });
  const refresh = async () => {
    message.success('工程已更新');
    await queryClient.invalidateQueries();
  };
  const start = useRenovationsControllerStart({
    mutation: { onSuccess: refresh, onError: showError },
  });
  const complete = useRenovationsControllerComplete({
    mutation: { onSuccess: refresh, onError: showError },
  });
  const cancel = useRenovationsControllerCancel({
    mutation: { onSuccess: refresh, onError: showError },
  });
  const pending = start.isPending || complete.isPending || cancel.isPending;
  return (
    <Card
      title="装修工程"
      style={{ marginBottom: 16 }}
      extra={
        <Button type="primary" onClick={() => setCreating(true)}>
          创建装修工程
        </Button>
      }
    >
      <Table<Renovation>
        rowKey="id"
        dataSource={query.data?.data ?? []}
        loading={query.isLoading}
        pagination={{ pageSize: 10 }}
        columns={[
          { title: '工程', dataIndex: 'title' },
          { title: '公寓', render: (_, order) => order.apartment?.name },
          {
            title: '影响房间',
            render: (_, order) =>
              order.roomIds
                .map(
                  (id) =>
                    rooms.data?.data.items.find((room) => room.id === id)
                      ?.roomNo ?? '房间',
                )
                .join('、'),
          },
          {
            title: '施工日期',
            render: (_, order) =>
              `${formatDate(order.startDate)} 至 ${formatDate(order.endDate)}`,
          },
          {
            title: '状态',
            render: (_, order) => <Tag>{labels[order.status]}</Tag>,
          },
          {
            title: '操作',
            render: (_, order) => (
              <Space>
                {order.status === 'PLANNED' && (
                  <Button
                    type="link"
                    disabled={pending}
                    onClick={() => start.mutate({ id: order.id })}
                  >
                    开始装修
                  </Button>
                )}
                {order.status === 'IN_PROGRESS' && (
                  <Button
                    type="link"
                    disabled={pending}
                    onClick={() => complete.mutate({ id: order.id })}
                  >
                    装修完工
                  </Button>
                )}
                {(order.status === 'PLANNED' ||
                  order.status === 'IN_PROGRESS') && (
                  <Popconfirm
                    title="确认取消该工程？"
                    onConfirm={() => cancel.mutate({ id: order.id })}
                  >
                    <Button type="link" danger disabled={pending}>
                      取消
                    </Button>
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]}
      />
      <RenovationCreateModal
        open={creating}
        onClose={() => setCreating(false)}
      />
    </Card>
  );
}
