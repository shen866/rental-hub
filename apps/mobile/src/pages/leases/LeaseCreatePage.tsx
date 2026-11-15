import dayjs from 'dayjs';
import DateField from '../../components/DateField';
import { Button } from 'antd-mobile';
import { useState } from 'react';
import {
  useRoomsControllerGetById,
  useRoomsControllerListOptions,
} from '@rental-hub/api-client';
import PageHeader from '../../components/PageHeader';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { today } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import LeaseCreatePopup from '../rooms/LeaseCreatePopup';
import RoomSelectionGrid from './RoomSelectionGrid';

/** 选择空房后进入签约表单，补齐桌面端独立新建租约流程。 */
export default function LeaseCreatePage() {
  const pageHeader = <PageHeader title="新建租约" back="/leases" sticky />;
  const { user } = useAuth();
  const canManage = hasPermission(user, 'lease:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canCreate = canManage && canViewRooms;
  const [leaseStart, setLeaseStart] = useState(today());
  const [leaseEnd, setLeaseEnd] = useState('');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const rooms = useRoomsControllerListOptions(
    {
      status: 'VACANT',
      availableFrom: leaseStart || today(),
      availableTo: leaseEnd || leaseStart || today(),
      pageSize: 1000,
    },
    { query: { enabled: canCreate } },
  );
  const room = useRoomsControllerGetById(selectedRoomId ?? '', {
    query: { enabled: Boolean(selectedRoomId) && canViewRooms },
  });

  if (!canCreate) {
    return (
      <div className="page">
        {pageHeader}
        <Section title="新建租约">
          <p className="empty-hint">新建租约需要租约管理和房间查看权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      {pageHeader}
      <Section title="选择空置房间">
        {!selectedRoomId && (
          <div className="lease-date-filters">
            <div className="date-filter-field">
              <span className="form-field-label" id="lease-start-label">
                计划开始日期
              </span>
              <DateField
                labelledBy="lease-start-label"
                maxDate={dayjs().add(7, 'day').format('YYYY-MM-DD')}
                value={leaseStart}
                onChange={(value) => {
                  setLeaseStart(value);
                  if (
                    leaseEnd &&
                    !dayjs(leaseEnd).isAfter(dayjs(value), 'day')
                  ) {
                    setLeaseEnd('');
                  }
                }}
              />
            </div>
            <div className="date-filter-field">
              <span className="form-field-label" id="lease-end-label">
                计划结束日期
              </span>
              <DateField
                labelledBy="lease-end-label"
                minDate={dayjs(leaseStart).add(1, 'day').format('YYYY-MM-DD')}
                value={leaseEnd}
                onChange={setLeaseEnd}
              />
            </div>
          </div>
        )}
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
                  initialStartDate={leaseStart}
                  initialEndDate={leaseEnd}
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
            <RoomSelectionGrid
              rooms={rooms.data?.data.items ?? []}
              onSelect={setSelectedRoomId}
            />
          </AsyncContent>
        )}
      </Section>
    </div>
  );
}
