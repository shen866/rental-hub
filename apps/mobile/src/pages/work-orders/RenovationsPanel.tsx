import { Button, Card, Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useRenovationsControllerList,
  useRenovationsControllerStart,
  useRenovationsControllerComplete,
  useRenovationsControllerCancel,
  useRoomsControllerListOptions,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { formatDate, getErrorMessage } from '../../lib/format';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import RenovationCreatePopup from './RenovationCreatePopup';

const labels: Record<string, string> = {
  PLANNED: '待开工',
  IN_PROGRESS: '已开工',
  COMPLETED: '已完工',
  CANCELLED: '已取消',
};

/** 装修工单独立管理；按时间范围影响选定房间的出租。 */
export default function RenovationsPanel() {
  const { user } = useAuth();
  const canView = hasPermission(user, 'work_order:view');
  const canManage = hasPermission(user, 'work_order:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canCreate =
    canManage && canViewRooms && hasPermission(user, 'apartment:view');
  const [creating, setCreating] = useState(false);
  const queryClient = useQueryClient();
  const query = useRenovationsControllerList(undefined, {
    query: { enabled: canView },
  });
  const rooms = useRoomsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: canViewRooms && canView } },
  );
  const refresh = async () => {
    await queryClient.invalidateQueries();
  };
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };
  const start = useRenovationsControllerStart({
    mutation: { onSuccess: refresh, onError },
  });
  const complete = useRenovationsControllerComplete({
    mutation: { onSuccess: refresh, onError },
  });
  const cancel = useRenovationsControllerCancel({
    mutation: { onSuccess: refresh, onError },
  });
  const pending = start.isPending || complete.isPending || cancel.isPending;
  return (
    <Section
      title="装修工程"
      extra={
        canCreate && (
          <Button
            size="small"
            color="primary"
            onClick={() => setCreating(true)}
          >
            创建工程
          </Button>
        )
      }
    >
      <p className="empty-hint">
        开工后仅所选房间在施工日期内不可出租；其他房间正常经营。
      </p>
      {canView && (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!query.data?.data.length}
          onRetry={() => void query.refetch()}
        >
          <div className="record-list">
            {(query.data?.data ?? []).map((order) => (
              <Card
                key={order.id}
                title={order.title}
                extra={
                  <StatusTag
                    status={order.status}
                    label={labels[order.status]}
                  />
                }
              >
                <p>{order.apartment?.name}</p>
                <p>
                  {formatDate(order.startDate)} 至 {formatDate(order.endDate)}
                </p>
                <p>
                  影响房间：
                  {order.roomIds
                    .map(
                      (id) =>
                        rooms.data?.data.items.find((room) => room.id === id)
                          ?.roomNo ?? '房间',
                    )
                    .join('、')}
                </p>
                {canManage && (
                  <div className="inline-actions">
                    {order.status === 'PLANNED' && (
                      <Button
                        size="small"
                        color="primary"
                        disabled={pending}
                        onClick={() => start.mutate({ id: order.id })}
                      >
                        开始装修
                      </Button>
                    )}
                    {order.status === 'IN_PROGRESS' && (
                      <Button
                        size="small"
                        color="primary"
                        disabled={pending}
                        onClick={() => complete.mutate({ id: order.id })}
                      >
                        装修完工
                      </Button>
                    )}
                    {(order.status === 'PLANNED' ||
                      order.status === 'IN_PROGRESS') && (
                      <Button
                        size="small"
                        color="danger"
                        fill="outline"
                        disabled={pending}
                        onClick={async () => {
                          if (
                            await Dialog.confirm({
                              content: '确认取消装修工程？',
                            })
                          )
                            cancel.mutate({ id: order.id });
                        }}
                      >
                        取消工程
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            ))}
          </div>
        </AsyncContent>
      )}
      {canCreate && (
        <RenovationCreatePopup
          visible={creating}
          onClose={() => setCreating(false)}
        />
      )}
    </Section>
  );
}
