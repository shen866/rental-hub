import { Alert, Button, Card, Popconfirm, Table, Tag } from 'antd';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  statusTone,
  getBookingsControllerListQueryKey,
  useBookingsControllerClose,
  useBookingsControllerCreate,
  useBookingsControllerList,
  type Booking,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage, useErrorMessage } from '../../lib/http';
import BookingFormModal from './BookingFormModal';

const PAGE_SIZE = 20;

/** 预订记录按创建时间分页，支持新增和结束。 */
export default function BookingListPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const onError = useErrorMessage();

  const [creating, setCreating] = useState(false);
  const [page, setPage] = useState(1);

  const permissions = user?.role?.permissions ?? [];
  const canManage =
    permissions.includes('*') || permissions.includes('lease:manage');
  const canView = canManage || permissions.includes('lease:view');

  const list = useBookingsControllerList(
    { page, pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: getBookingsControllerListQueryKey(),
    });

  const create = useBookingsControllerCreate({
    mutation: {
      onError,
      onSuccess: async () => {
        setPage(1);
        setCreating(false);
        await refresh();
      },
    },
  });
  const close = useBookingsControllerClose({
    mutation: { onError, onSuccess: refresh },
  });

  if (!canView)
    return <Alert type="warning" title="当前账号没有查看预订的权限" />;

  return (
    <Card
      title="预订记录"
      extra={
        canManage && (
          <Button type="primary" onClick={() => setCreating(true)}>
            新增预订
          </Button>
        )
      }
    >
      {list.error && <Alert type="error" title={getErrorMessage(list.error)} />}
      <Table<Booking>
        rowKey="id"
        loading={list.isLoading}
        dataSource={list.data?.data.items ?? []}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: list.data?.data.total,
          onChange: setPage,
          showSizeChanger: false,
        }}
        columns={[
          {
            title: '联系人',
            render: (_, row) => row.contactName ?? '历史预订',
          },
          { title: '联系电话', dataIndex: 'phone' },
          { title: '备注', dataIndex: 'note' },
          {
            title: '状态',
            render: (_, row) => (
              <Tag color={statusTone(row.closedAt ? 'CLOSED' : 'FOLLOWING')}>
                {row.closedAt ? '已结束' : '跟进中'}
              </Tag>
            ),
          },
          ...(canManage
            ? [
                {
                  title: '操作',
                  render: (_: unknown, row: Booking) =>
                    !row.closedAt && (
                      <Popconfirm
                        title="结束这条预订记录？"
                        onConfirm={() => close.mutate({ id: row.id })}
                      >
                        <Button type="link" disabled={close.isPending}>
                          结束预订
                        </Button>
                      </Popconfirm>
                    ),
                },
              ]
            : []),
        ]}
      />
      {creating && (
        <BookingFormModal
          pending={create.isPending}
          onClose={() => setCreating(false)}
          onSubmit={(data) => create.mutate({ data })}
        />
      )}
    </Card>
  );
}
