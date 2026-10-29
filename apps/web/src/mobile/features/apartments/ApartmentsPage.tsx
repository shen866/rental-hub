import { Button, Picker, Tabs, Toast } from 'antd-mobile';
import { AddOutline, DownOutline, RightOutline } from 'antd-mobile-icons';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ListState } from '../../components/UI';
import HeaderIconButton from '../../components/HeaderIconButton';
import { useHeaderAction } from '../../components/AppHeaderContext';
import { useRentalData } from '../../data/RentalDataContext';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { statusText } from '../../lib/format';
import LeaseForm from '../leases/LeaseForm';
import ApartmentForm from './ApartmentForm';
import RoomMatrix, {
  findRoomLease,
  roomStatusText,
  type RoomRecord,
} from './RoomMatrix';

const statusFilters = ['全部', '空置', '在租', '退租中'] as const;

export default function ApartmentsPage() {
  const navigate = useNavigate();
  const { apartments, leases, loading, error, refresh, retry } =
    useRentalData();
  const [apartmentId, setApartmentId] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [filter, setFilter] = useState<(typeof statusFilters)[number]>('全部');
  const [createOpen, setCreateOpen] = useState(false);
  const [leaseRoomId, setLeaseRoomId] = useState('');
  const [leaseOpen, setLeaseOpen] = useState(false);
  const can = usePermission();
  const headerAction = useMemo(
    () =>
      can(PERMISSIONS.apartmentManage) ? (
        <HeaderIconButton
          label="新增公寓"
          icon={<AddOutline />}
          onClick={() => setCreateOpen(true)}
        />
      ) : null,
    [can],
  );
  useHeaderAction(headerAction);
  const apartment =
    apartments.find((item) => item.id === apartmentId) ?? apartments[0];
  const rooms = (apartment?.rooms ?? []).filter((room) => {
    if (filter === '全部') return true;
    return roomStatusText(room, findRoomLease(room.id, leases)) === filter;
  });

  const handleRoomSelect = (
    room: RoomRecord,
    lease = findRoomLease(room.id, leases),
  ) => {
    if (lease?.status === 'TERMINATING') {
      void navigate('/checkouts');
      return;
    }
    if (lease) {
      void navigate(`/leases/${lease.id}`);
      return;
    }
    if (room.status === 'VACANT' && can(PERMISSIONS.leaseManage)) {
      setLeaseRoomId(room.id);
      setLeaseOpen(true);
      return;
    }
    Toast.show(`该房间当前为${statusText(room.status)}状态`);
  };

  return (
    <div className="page standard-page apartments-page">
      {apartment && (
        <>
          <div className="apartment-switcher">
            <Button
              fill="none"
              className="apartment-picker-button"
              onClick={() => setPickerOpen(true)}
            >
              <span>
                <strong>{apartment.name}</strong>
                <small>{apartment.address}</small>
              </span>
              <DownOutline />
            </Button>
            <Button
              fill="none"
              className="apartment-detail-link"
              onClick={() => void navigate(`/apartments/${apartment.id}`)}
            >
              公寓资料 <RightOutline />
            </Button>
          </div>
          <Tabs
            className="soft-tabs"
            stretch={false}
            activeKey={filter}
            onChange={(key) => setFilter(key as (typeof statusFilters)[number])}
          >
            {statusFilters.map((key) => (
              <Tabs.Tab title={key} key={key} />
            ))}
          </Tabs>
          <div className="list-caption">
            {rooms.length} 个房间<span>共 {apartment.rooms.length} 间</span>
          </div>
        </>
      )}
      <ListState
        loading={loading}
        error={error}
        onRetry={() => void retry()}
        empty={!apartment || !rooms.length}
        emptyText={apartment ? '当前筛选下没有房间' : '先新增一处公寓'}
      />
      {apartment && (
        <RoomMatrix
          rooms={rooms}
          leases={leases}
          onRoomSelect={handleRoomSelect}
        />
      )}
      <Picker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onConfirm={(value) => setApartmentId(String(value[0] ?? ''))}
        value={apartment ? [apartment.id] : []}
        columns={[
          apartments.map((item) => ({ label: item.name, value: item.id })),
        ]}
      />
      <ApartmentForm
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => {
          void refresh();
        }}
      />
      <LeaseForm
        key={leaseRoomId || 'unselected'}
        initialRoomId={leaseRoomId}
        open={leaseOpen}
        onClose={() => setLeaseOpen(false)}
        onSaved={() => {
          void refresh();
        }}
      />
    </div>
  );
}
