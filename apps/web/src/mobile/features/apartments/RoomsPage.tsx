import { Button, SearchBar, Tabs } from 'antd-mobile';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ListState, Status } from '../../components/UI';
import { outstanding, useRentalData } from '../../data/RentalDataContext';
import { useScrollRestoration } from '../../hooks/useScrollRestoration';
import { useUrlParam } from '../../hooks/useUrlParam';
import RoomListItem from './RoomListItem';
import RoomMatrix, { findRoomLease, type RoomRecord } from './RoomMatrix';
import RoomOperationsPanel from './RoomOperationsPanel';
import './apartment-detail.css';

const filters = ['全部', '在租', '空置', '即将到期', '欠费', '退租中'] as const;

/** 展示并管理当前公寓经营信息；所有房间统一进入房间详情。 */
export default function RoomsPage() {
  const { apartmentId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { apartments, leases, bills, loading, error, retry } = useRentalData();
  const [query, setQuery] = useUrlParam('keyword');
  const [filter, setFilter] = useUrlParam('filter', '全部');
  const [view, setView] = useUrlParam('view', 'list');
  const apartment = apartments.find((item) => item.id === apartmentId);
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
    void navigate(`/rooms/${room.id}`);
  };
  useScrollRestoration(
    `${location.pathname}${location.search}`,
    Boolean(apartment) && !loading,
  );

  return (
    <div className="page standard-page rooms-page">
      {apartment && (
        <>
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
            <Button
              fill="none"
              color="primary"
              size="small"
              aria-label="查看公寓硬件与上游信息"
              onClick={() => void navigate(`/apartments/${apartment.id}`)}
            >
              公寓详情
            </Button>
          </section>
          <RoomOperationsPanel
            apartment={apartment}
            bills={bills}
            onSelectVacant={() => setFilter('空置')}
          />
        </>
      )}
      <Tabs
        className="filter-tabs"
        stretch={false}
        activeKey={filter}
        onChange={setFilter}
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
      <p className="page-end">— 已经到底了 —</p>
    </div>
  );
}
