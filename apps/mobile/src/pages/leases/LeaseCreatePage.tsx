import { Button } from 'antd-mobile';
import { useState } from 'react';
import {
  useRoomsControllerGetById,
  useRoomsControllerListOptions,
} from '@rental-hub/api-client';
import { usePageTitle } from '../../components/AppHeader';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import Section from '../../components/Section';
import { formatMoney } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import LeaseCreatePopup from '../rooms/LeaseCreatePopup';

/** 选择空房后进入签约表单，补齐桌面端独立新建租约流程。 */
export default function LeaseCreatePage() {
  usePageTitle('新建租约', '/leases');
  const { user } = useAuth();
  const canManage = hasPermission(user, 'lease:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canCreate = canManage && canViewRooms;
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const rooms = useRoomsControllerListOptions(
    { status: 'VACANT', pageSize: 1000 },
    { query: { enabled: canCreate } },
  );
  const room = useRoomsControllerGetById(selectedRoomId ?? '', {
    query: { enabled: Boolean(selectedRoomId) && canViewRooms },
  });

  if (!canCreate) {
    return (
      <div className="page">
        <Section title="新建租约">
          <p className="empty-hint">新建租约需要租约管理和房间查看权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      <Section title="选择空置房间">
        <p className="empty-hint">
          选择可出租房间后填写租客、租期和入住读数，提交后生成待首款租约。
        </p>
        {selectedRoomId ? (
          <AsyncContent
            loading={room.isLoading}
            error={room.error}
            empty={!room.data?.data}
            onRetry={() => void room.refetch()}
          >
            {room.data?.data && (
              <>
                <Button fill="none" onClick={() => setSelectedRoomId(null)}>
                  返回空房列表
                </Button>
                <LeaseCreatePopup
                  room={room.data.data}
                  roomId={selectedRoomId}
                  visible
                  onClose={() => setSelectedRoomId(null)}
                />
              </>
            )}
          </AsyncContent>
        ) : (
          <AsyncContent
            loading={rooms.isLoading}
            error={rooms.error}
            empty={!(rooms.data?.data.items.length ?? 0)}
            onRetry={() => void rooms.refetch()}
          >
            <div className="record-list">
              {(rooms.data?.data.items ?? []).map((item) => (
                <EntityCard
                  key={item.id}
                  title={`${item.apartmentName} · ${item.roomNo}`}
                  subtitle={`${item.floor ?? '—'} 层 · ${item.area ? `${item.area}㎡` : '面积未录入'}`}
                  ariaLabel={`为${item.apartmentName} ${item.roomNo}签约`}
                  onClick={() => setSelectedRoomId(item.id)}
                >
                  <div className="inline-actions">
                    <span className="metric-label">目标租金</span>
                    <strong>{formatMoney(item.targetRent)}</strong>
                  </div>
                </EntityCard>
              ))}
            </div>
          </AsyncContent>
        )}
      </Section>
    </div>
  );
}
