import { Button, SearchBar, Tabs } from 'antd-mobile';
import { AddOutline, RightOutline } from 'antd-mobile-icons';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ListState, Metric, PageHeader, Status } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { money } from '../../lib/format';
import ApartmentForm from './ApartmentForm';
import { apartmentStatusText } from './apartmentStatus';

/** 展示真实公寓台账，并提供筛选、状态查看和新建公寓入口。 */
export default function ApartmentsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const { apartments, overview, loading, error, refresh, retry } =
    useRentalData();
  const filter = params.get('status') ?? '全部';
  const filtered = useMemo(
    () =>
      apartments.filter(
        (item) =>
          `${item.name}${item.address}`.includes(query) &&
          (filter === '全部' ||
            (filter === '经营中'
              ? item.status === 'DELIVERED'
              : item.status !== 'DELIVERED')),
      ),
    [apartments, query, filter],
  );
  const roomCount = apartments.reduce(
    (sum, item) => sum + item.rooms.length,
    0,
  );
  const occupied = apartments
    .flatMap((item) => item.rooms)
    .filter((room) => room.status === 'OCCUPIED').length;
  return (
    <div className="page standard-page">
      <PageHeader
        eyebrow="PROPERTY"
        title="房源"
        action={
          <Button
            color="primary"
            size="small"
            onClick={() => setCreateOpen(true)}
          >
            <AddOutline />
            新增公寓
          </Button>
        }
      />
      <SearchBar
        className="soft-search-bar"
        placeholder="搜索公寓名称或地址"
        value={query}
        onChange={setQuery}
      />
      <Tabs
        className="soft-tabs"
        stretch={false}
        activeKey={filter}
        onChange={(key) => setParams(key === '全部' ? {} : { status: key })}
      >
        {['全部', '经营中', '筹备中'].map((key) => (
          <Tabs.Tab title={key} key={key} />
        ))}
      </Tabs>
      <div className="property-summary">
        <Metric label="公寓" value={`${apartments.length} 栋`} />
        <Metric label="房间" value={`${roomCount} 间`} />
        <Metric label="空置" value={`${roomCount - occupied} 间`} />
      </div>
      <div className="list-caption">
        {filtered.length} 栋公寓<span>真实房源台账</span>
      </div>
      <ListState
        loading={loading}
        error={error}
        onRetry={() => void retry()}
        empty={!filtered.length}
      />
      <section className="apartment-list">
        {filtered.map((apartment) => {
          const rooms = apartment.rooms.length;
          const count = apartment.rooms.filter(
            (room) => room.status === 'OCCUPIED',
          ).length;
          const ledger = overview?.rows.find(
            (row) => row.apartmentId === apartment.id,
          );
          return (
            <button
              type="button"
              className="apartment-card"
              key={apartment.id}
              onClick={() => void navigate(`/apartments/${apartment.id}`)}
            >
              <div className="apartment-title">
                <div>
                  <span className="property-code">
                    {apartment.name.slice(0, 1)}
                  </span>
                  <div>
                    <h3>{apartment.name}</h3>
                    <p>{apartment.address}</p>
                  </div>
                </div>
                <Status>{apartmentStatusText(apartment.status)}</Status>
              </div>
              <div className="apartment-data">
                <div>
                  <strong>
                    {count}
                    <small> / {rooms}</small>
                  </strong>
                  <span>在租房量</span>
                </div>
                <div>
                  <strong>
                    {rooms ? Math.round((count / rooms) * 100) : 0}%
                  </strong>
                  <span>当前出租率</span>
                </div>
                <div>
                  <strong>{money(ledger?.receivable ?? 0)}</strong>
                  <span>本月应收</span>
                </div>
              </div>
              <div className="card-footer">
                <span>查看房间、表计与拿房合同</span>
                <RightOutline />
              </div>
            </button>
          );
        })}
      </section>
      <ApartmentForm
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => {
          void refresh();
        }}
      />
    </div>
  );
}
