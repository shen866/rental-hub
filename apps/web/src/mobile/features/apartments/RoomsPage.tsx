import { Button, SearchBar, Tabs, Toast } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import HeaderIconButton from '../../components/HeaderIconButton';
import { useHeaderAction } from '../../components/AppHeaderContext';
import { ListState, SectionTitle, Status } from '../../components/UI';
import { outstanding, useRentalData } from '../../data/RentalDataContext';
import { statusText } from '../../lib/format';
import { useUrlParam } from '../../hooks/useUrlParam';
import RoomListItem from './RoomListItem';
import RoomMatrix, { findRoomLease, type RoomRecord } from './RoomMatrix';

const filters = ['全部', '在租', '空置', '即将到期', '欠费', '退租中'] as const;

/** 单处公寓的房态列表与楼层速览，并保留签约、合同和退租入口。 */
export default function RoomsPage() {
  const { apartmentId = '' } = useParams();
  const navigate = useNavigate();
  const { apartments, leases, bills, loading, error, retry } = useRentalData();
  const [query, setQuery] = useUrlParam('keyword');
  const [filter, setFilter] = useState<(typeof filters)[number]>('全部');
  const [view, setView] = useState<'list' | 'grid'>('list');
  const can = usePermission();
  const apartment = apartments.find((item) => item.id === apartmentId);
  const headerAction = useMemo(
    () =>
      apartment ? (
        <HeaderIconButton
          label="公寓资料"
          icon={<RightOutline />}
          onClick={() => void navigate(`/apartments/${apartment.id}`)}
        />
      ) : null,
    [apartment, navigate],
  );
  useHeaderAction(headerAction);
  const rooms = apartment?.rooms ?? [];
  const findLease = (room: RoomRecord) => findRoomLease(room.id, leases);
  const findBill = (room: RoomRecord) =>
    bills.find(
      (bill) => bill.lease.room.id === room.id && outstanding(bill) > 0,
    );
  const matchesFilter = (room: RoomRecord) => {
    const lease = findLease(room);
    const bill = findBill(room);
    if (filter === '全部') return true;
    if (filter === '欠费') return !!bill;
    if (filter === '即将到期')
      return (
        lease?.status === 'ACTIVE' &&
        !!lease.endDate &&
        new Date(lease.endDate).getTime() - Date.now() <= 30 * 86400000
      );
    if (filter === '在租') return !!lease && lease.status !== 'TERMINATING';
    if (filter === '退租中') return lease?.status === 'TERMINATING';
    return room.status === 'VACANT';
  };
  const filtered = rooms.filter((room) => {
    const lease = findLease(room);
    return (
      matchesFilter(room) &&
      `${room.roomNo}${lease?.tenant.name ?? ''}`.includes(query)
    );
  });
  const occupied = rooms.filter((room) => room.status === 'OCCUPIED').length;
  const occupancy = rooms.length
    ? Math.round((occupied / rooms.length) * 100)
    : 0;
  const handleRoomSelect = (room: RoomRecord): void => {
    const lease = findLease(room);
    if (lease?.status === 'TERMINATING') return void navigate('/checkouts');
    if (lease) return void navigate(`/leases/${lease.id}`);
    if (room.status === 'VACANT' && can(PERMISSIONS.leaseManage))
      return void navigate(`/leases/new?roomId=${room.id}`);
    Toast.show(`该房间当前为${statusText(room.status)}状态`);
  };

  return (
    <div className="page standard-page rooms-page">
      {apartment && (
        <section className="rooms-apartment-strip">
          <span className="apartment-logo">{apartment.name.slice(0, 1)}</span>
          <div>
            <strong>
              {apartment.name} <Status>{`出租率 ${occupancy}%`}</Status>
            </strong>
            <small>
              {apartment.address} · {rooms.length} 间
            </small>
          </div>
        </section>
      )}
      <Tabs
        className="filter-tabs"
        stretch={false}
        activeKey={filter}
        onChange={(key) => setFilter(key as (typeof filters)[number])}
      >
        {filters.map((key) => (
          <Tabs.Tab title={key} key={key} />
        ))}
      </Tabs>
      <div className="room-search-row">
        <SearchBar
          className="soft-search-bar"
          placeholder="搜索房号 / 租客姓名"
          value={query}
          onChange={setQuery}
        />
        <Button
          fill="none"
          className="view-toggle"
          onClick={() => setView(view === 'list' ? 'grid' : 'list')}
        >
          {view === 'list' ? '速览' : '列表'}
        </Button>
      </div>
      <ListState
        loading={loading}
        error={error}
        onRetry={() => void retry()}
        empty={!apartment || !filtered.length}
        emptyText={!apartment ? '未找到该公寓' : '当前筛选下没有房间'}
      />
      {view === 'list' ? (
        <section className="room-list" aria-label="房间列表">
          {filtered.map((room) => (
            <RoomListItem
              key={room.id}
              room={room}
              lease={findLease(room)}
              bill={findBill(room)}
              onClick={() => handleRoomSelect(room)}
            />
          ))}
        </section>
      ) : (
        <RoomMatrix
          rooms={filtered}
          leases={leases}
          onRoomSelect={handleRoomSelect}
        />
      )}
      {view === 'list' && !!filtered.length && (
        <SectionTitle title="楼层速览" />
      )}
      {view === 'list' && !!filtered.length && (
        <RoomMatrix
          rooms={filtered}
          leases={leases}
          onRoomSelect={handleRoomSelect}
          compact
        />
      )}
      <p className="page-end">— 已经到底了 —</p>
    </div>
  );
}
