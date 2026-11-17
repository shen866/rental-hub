import { Button, Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useRenovationsControllerList,
  useRenovationsControllerStart,
  useRenovationsControllerComplete,
  useRenovationsControllerCancel,
  useRoomsControllerListOptions,
} from '@rental-hub/api-client';
import { formatDate, getErrorMessage } from '../../lib/format';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import RenovationCreatePopup from './RenovationCreatePopup';
import layoutStyles from '../../styles/layout.module.css';
import recordStyles from '../../styles/record.module.css';

const labels: Record<string, string> = {
  PLANNED: '待开工',
  IN_PROGRESS: '已开工',
  COMPLETED: '已完工',
  CANCELLED: '已取消',
};

/** 管理当前公寓的装修与维护工程，按施工日期限制所选房间出租。 */
export default function RenovationsPanel({
  apartmentId,
  canView,
  canManage,
  canViewRooms,
}: {
  apartmentId: string;
  canView: boolean;
  canManage: boolean;
  canViewRooms: boolean;
}) {
  const canCreate = canManage && canViewRooms;
  const [creating, setCreating] = useState(false);
  const queryClient = useQueryClient();
  const query = useRenovationsControllerList(
    { apartmentId },
    {
      query: { enabled: canView },
    },
  );
  const rooms = useRoomsControllerListOptions(
    { apartmentId, pageSize: 1000 },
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
      {canView && (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!query.data?.data.length}
          emptyDescription="开工后仅所选房间在施工日期内不可出租；其他房间正常经营。"
          onRetry={() => void query.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {(query.data?.data ?? []).map((order) => (
              <EntityCard
                key={order.id}
                title={order.title}
                subtitle={`${formatDate(order.startDate)} 至 ${formatDate(order.endDate)}`}
                status={
                  <StatusTag
                    status={order.status}
                    label={labels[order.status]}
                  />
                }
                actions={
                  canManage &&
                  ['PLANNED', 'IN_PROGRESS'].includes(order.status) && (
                    <>
                      {order.status === 'PLANNED' && (
                        <Button
                          size="small"
                          color="primary"
                          disabled={pending}
                          onClick={() => start.mutate({ id: order.id })}
                        >
                          开工
                        </Button>
                      )}
                      {order.status === 'IN_PROGRESS' && (
                        <Button
                          size="small"
                          color="primary"
                          disabled={pending}
                          onClick={() => complete.mutate({ id: order.id })}
                        >
                          登记完工
                        </Button>
                      )}
                      <Button
                        size="small"
                        color="danger"
                        fill="outline"
                        disabled={pending}
                        onClick={async () => {
                          if (
                            await Dialog.confirm({
                              content: '确认取消该工程？',
                            })
                          )
                            cancel.mutate({ id: order.id });
                        }}
                      >
                        取消工程
                      </Button>
                    </>
                  )
                }
              >
                <p className={recordStyles.recordRowDescription}>
                  影响房间：
                  {order.roomIds
                    .map(
                      (id) =>
                        rooms.data?.data.items.find((room) => room.id === id)
                          ?.roomNo ?? '房间',
                    )
                    .join('、')}
                </p>
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
      )}
      {!canView && (
        <p className={layoutStyles.emptyHint}>
          当前账号可创建工程，但没有查看已有工程的权限。
        </p>
      )}
      {canCreate && (
        <RenovationCreatePopup
          apartmentId={apartmentId}
          visible={creating}
          onClose={() => setCreating(false)}
        />
      )}
    </Section>
  );
}
