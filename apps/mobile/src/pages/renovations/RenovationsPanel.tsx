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
import DetailListSection from '../../components/DetailListSection';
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

/** 管理装修与维护工程，按施工日期限制所选房间出租。 */
export default function RenovationsPanel({
  apartmentId,
  canView,
  canManage,
  canViewRooms,
  canCreate,
}: {
  apartmentId: string;
  canView: boolean;
  canManage: boolean;
  canViewRooms: boolean;
  canCreate: boolean;
}) {
  const [creating, setCreating] = useState(false);
  const queryClient = useQueryClient();
  const query = useRenovationsControllerList(
    apartmentId ? { apartmentId } : undefined,
    {
      query: { enabled: canView },
    },
  );
  const rooms = useRoomsControllerListOptions(
    { apartmentId, pageSize: 1000 },
    { query: { enabled: canViewRooms && canView && !!apartmentId } },
  );
  const roomNumbers = new Map(
    (rooms.data?.data.items ?? []).map(({ id, roomNo }) => [id, roomNo]),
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
    <DetailListSection
      title="工程记录"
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
                subtitle={order.apartment?.name ?? '公寓'}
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
                  施工日期：{formatDate(order.startDate)} 至{' '}
                  {formatDate(order.endDate)}
                </p>
                <p className={recordStyles.recordRowDescription}>
                  影响房间：
                  {roomNumbers.size
                    ? order.roomIds
                        .map((id) => roomNumbers.get(id) ?? '房间')
                        .join('、')
                    : `${order.roomIds.length} 间`}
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
      {canCreate && creating && (
        <RenovationCreatePopup
          initialApartmentId={apartmentId}
          onClose={() => setCreating(false)}
        />
      )}
    </DetailListSection>
  );
}
