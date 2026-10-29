import { Button, Tabs, Toast } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useApartmentsControllerGetById,
  useMasterLeasesControllerActivate,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import {
  DetailHeader,
  Eyebrow,
  ListState,
  Metric,
  Status,
} from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { date, errorMessage, money, statusText } from '../../lib/format';
import MasterLeaseForm from '../modules/MasterLeaseForm';
import LeaseForm from '../leases/LeaseForm';
import ApartmentDeliveryActions from './ApartmentDeliveryActions';
import ApartmentMaintenance from './ApartmentMaintenance';
import MetersPanel from './MetersPanel';
import RoomBatchForm from './RoomBatchForm';
import RoomMaintenance from './RoomMaintenance';
import RoomMatrix from './RoomMatrix';
import { apartmentStatusText, operationStatusText } from './apartmentStatus';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import './apartment-detail.css';

/** 按路由 ID 查询公寓，串联房间、拿房签约、交付和经营状态操作。 */
export default function ApartmentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tab, setTab] = useState('房间');
  const [roomsOpen, setRoomsOpen] = useState(false);
  const [leaseOpen, setLeaseOpen] = useState(false);
  const [rentingOpen, setRentingOpen] = useState(false);
  const [rentingRoomId, setRentingRoomId] = useState('');
  const [activatingId, setActivatingId] = useState('');
  const { overview, leases, refresh } = useRentalData();
  const can = usePermission();
  const apartmentQuery = useApartmentsControllerGetById(id ?? '', {
    query: { enabled: Boolean(id) },
  });
  const masterLeases = useMasterLeasesControllerList(
    { pageSize: 100, apartmentId: id },
    { query: { enabled: can(PERMISSIONS.masterLeaseView) } },
  );
  const activate = useMasterLeasesControllerActivate({
    mutation: {
      onSuccess() {
        Toast.show('拿房合同已激活');
        setActivatingId('');
        void refresh();
      },
      onError(error) {
        setActivatingId('');
        Toast.show(errorMessage(error));
      },
    },
  });
  const apartment = apartmentQuery.data?.data;
  const contracts = masterLeases.data?.data.items ?? [];

  if (apartmentQuery.isLoading) {
    return (
      <div className="page">
        <DetailHeader title="公寓详情" />
        <ListState loading />
      </div>
    );
  }
  if (!apartment) {
    return (
      <div className="page">
        <DetailHeader title="公寓详情" />
        <ListState
          error={apartmentQuery.error}
          onRetry={() => void apartmentQuery.refetch()}
        />
        {!apartmentQuery.isError && <p className="empty-note">未找到该公寓</p>}
      </div>
    );
  }

  const rooms = apartment.rooms.length;
  const occupied = apartment.rooms.filter(
    (room) => room.status === 'OCCUPIED',
  ).length;
  const receivable =
    overview?.rows.find((row) => row.apartmentId === apartment.id)
      ?.receivable ?? 0;

  return (
    <div className="page detail-page">
      <DetailHeader title="公寓详情" />
      <section className="detail-hero">
        <Eyebrow>APARTMENT</Eyebrow>
        <h1>{apartment.name}</h1>
        <p>{apartment.address}</p>
        <Status>{apartmentStatusText(apartment.status)}</Status>
        <div className="detail-metrics">
          <Metric label="在租 / 房间" value={`${occupied} / ${rooms}`} />
          <Metric
            label="出租率"
            value={`${rooms ? Math.round((occupied / rooms) * 100) : 0}%`}
          />
          <Metric label="本月应收" value={money(receivable)} />
        </div>
        <ApartmentDeliveryActions
          apartment={apartment}
          onSaved={() => {
            void refresh();
            void apartmentQuery.refetch();
          }}
        />
        <ApartmentMaintenance apartment={apartment} />
      </section>
      <Tabs
        className="soft-tabs"
        stretch={false}
        activeKey={tab}
        onChange={setTab}
      >
        {[
          '房间',
          ...(can(PERMISSIONS.masterLeaseView) ? ['拿房合同'] : []),
          '表计',
          '基础资料',
        ].map((key) => (
          <Tabs.Tab title={key} key={key} />
        ))}
      </Tabs>
      {tab === '房间' && (
        <section className="room-section">
          <div className="list-caption">
            {rooms} 个房间<span>在租房间可查看租约</span>
          </div>
          <div className="room-list-actions">
            <Button
              color="primary"
              size="small"
              onClick={() => setRoomsOpen(true)}
            >
              <AddOutline /> 批量添加房间
            </Button>
          </div>
          <ListState empty={!rooms} />
          <RoomMatrix
            rooms={apartment.rooms}
            leases={leases}
            onRoomSelect={(room, lease) => {
              if (lease?.status === 'TERMINATING') {
                void navigate('/checkouts');
              } else if (lease) {
                void navigate(`/leases/${lease.id}`);
              } else if (room.status === 'VACANT') {
                setRentingRoomId(room.id);
                setRentingOpen(true);
              } else {
                Toast.show(`该房间当前为${statusText(room.status)}状态`);
              }
            }}
          />
          <RoomMaintenance
            rooms={apartment.rooms}
            onSaved={() => {
              void refresh();
              void apartmentQuery.refetch();
            }}
          />
        </section>
      )}
      {tab === '表计' && <MetersPanel apartment={apartment} />}
      {tab === '拿房合同' && (
        <section className="simple-list">
          <div className="room-list-actions">
            <Button
              color="primary"
              size="small"
              onClick={() => setLeaseOpen(true)}
            >
              <AddOutline /> 发起拿房签约
            </Button>
          </div>
          <ListState
            loading={masterLeases.isLoading}
            error={masterLeases.error}
            onRetry={() => void masterLeases.refetch()}
            empty={!contracts.length}
          />
          {contracts.map((lease) => (
            <div className="contract-panel" key={lease.id}>
              <Status>{statusText(lease.status)}</Status>
              <h3>{apartment.name}拿房合同</h3>
              <p>
                {date(lease.startDate)} — {date(lease.endDate)}
              </p>
              <div>
                <span>
                  房东 {lease.landlord.name} · 周期成本{' '}
                  {money(lease.rentAmount)}
                </span>
              </div>
              <p>约定交付 {date(lease.deliveryDate)}</p>
              <Button
                fill="none"
                size="small"
                onClick={() => void navigate(`/master-leases/${lease.id}`)}
              >
                合同详情
              </Button>
              {can(PERMISSIONS.masterLeaseManage) &&
                lease.status === 'DRAFT' && (
                  <Button
                    color="primary"
                    size="small"
                    loading={activate.isPending && activatingId === lease.id}
                    onClick={() => {
                      setActivatingId(lease.id);
                      activate.mutate({ id: lease.id });
                    }}
                  >
                    激活合同
                  </Button>
                )}
            </div>
          ))}
        </section>
      )}
      {tab === '基础资料' && (
        <section className="fact-section">
          <div>
            <span>公寓编号</span>
            <b>{apartment.code ?? apartment.id.slice(0, 8)}</b>
          </div>
          <div>
            <span>楼层数量</span>
            <b>{apartment.floors ?? '未设置'}</b>
          </div>
          <div>
            <span>交付状态</span>
            <b>{apartmentStatusText(apartment.status)}</b>
          </div>
          <div>
            <span>经营状态</span>
            <b>{operationStatusText(apartment.operationStatus)}</b>
          </div>
          <div>
            <span>创建时间</span>
            <b>{date(apartment.createdAt)}</b>
          </div>
        </section>
      )}
      <RoomBatchForm
        apartmentId={apartment.id}
        open={roomsOpen}
        onClose={() => setRoomsOpen(false)}
        onSaved={() => {
          void refresh();
        }}
      />
      <MasterLeaseForm
        apartmentId={apartment.id}
        open={leaseOpen}
        onClose={() => setLeaseOpen(false)}
        onSaved={() => {
          void refresh();
        }}
      />
      <LeaseForm
        key={rentingRoomId || 'unselected'}
        initialRoomId={rentingRoomId}
        open={rentingOpen}
        onClose={() => setRentingOpen(false)}
        onSaved={() => {
          void refresh();
          void apartmentQuery.refetch();
        }}
      />
    </div>
  );
}
