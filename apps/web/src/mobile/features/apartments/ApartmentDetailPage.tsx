import { Button, Tabs, Toast } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useApartmentsControllerGetById,
  useMasterLeasesControllerActivate,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import { ListState, Metric, Status } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { date, errorMessage, money, statusText } from '../../lib/format';
import MasterLeaseForm from '../modules/MasterLeaseForm';
import ApartmentDeliveryActions from './ApartmentDeliveryActions';
import ApartmentMaintenance from './ApartmentMaintenance';
import MetersPanel from './MetersPanel';
import RoomBatchForm from './RoomBatchForm';
import RoomMaintenance from './RoomMaintenance';
import { apartmentStatusText } from './apartmentStatus';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import './apartment-detail.css';

/** 管理公寓硬件档案、表计、拿房合同、交付和上游成本。 */
export default function ApartmentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tab, setTab] = useState('房间档案');
  const [roomsOpen, setRoomsOpen] = useState(false);
  const [leaseOpen, setLeaseOpen] = useState(false);
  const [activatingId, setActivatingId] = useState('');
  const { refresh } = useRentalData();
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
        <ListState loading />
      </div>
    );
  }
  if (!apartment) {
    return (
      <div className="page">
        <ListState
          error={apartmentQuery.error}
          onRetry={() => void apartmentQuery.refetch()}
        />
        {!apartmentQuery.isError && <p className="empty-note">未找到该公寓</p>}
      </div>
    );
  }

  const rooms = apartment.rooms.length;
  const activeContract = contracts.find((lease) => lease.status === 'ACTIVE');
  const changed = () => {
    void refresh();
    void apartmentQuery.refetch();
  };

  return (
    <div className="page detail-page apartment-detail-page">
      <section className="detail-hero">
        <div className="detail-hero-head">
          <h2>{apartment.name}</h2>
          <Status>{apartmentStatusText(apartment.status)}</Status>
          <ApartmentMaintenance apartment={apartment} />
        </div>
        <p>{apartment.address}</p>
        <div className="detail-metrics">
          <Metric label="房间档案" value={`${rooms} 间`} />
          <Metric label="楼层数量" value={apartment.floors ?? '未设置'} />
          <Metric
            label="上游周期成本"
            value={activeContract ? money(activeContract.rentAmount) : '未签约'}
          />
        </div>
      </section>
      <Tabs
        className="soft-tabs apartment-detail-tabs"
        stretch={false}
        activeKey={tab}
        onChange={setTab}
      >
        {[
          '房间档案',
          '表计档案',
          ...(can(PERMISSIONS.masterLeaseView) ? ['拿房合同'] : []),
          '基础资料',
        ].map((key) => (
          <Tabs.Tab title={key} key={key} />
        ))}
      </Tabs>
      {tab === '房间档案' && (
        <section className="room-section">
          {apartment.status !== 'TERMINATED' &&
            can(PERMISSIONS.apartmentManage) && (
              <div className="room-list-actions">
                <Button
                  color="primary"
                  size="small"
                  onClick={() => setRoomsOpen(true)}
                >
                  <AddOutline /> 批量添加房间
                </Button>
              </div>
            )}
          <div className="room-list-scroll">
            <ListState empty={!rooms} />
            <RoomMaintenance rooms={apartment.rooms} onSaved={changed} />
          </div>
        </section>
      )}
      {tab === '表计档案' && (
        <div className="apartment-detail-panel">
          <MetersPanel apartment={apartment} />
        </div>
      )}
      {tab === '拿房合同' && (
        <section className="simple-list">
          {can(PERMISSIONS.masterLeaseManage) && (
            <div className="room-list-actions">
              <Button
                color="primary"
                size="small"
                onClick={() => setLeaseOpen(true)}
              >
                <AddOutline /> 发起拿房签约
              </Button>
            </div>
          )}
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
              {lease.status === 'ACTIVE' &&
                lease.utilityBillingMode !== 'LANDLORD_BILL' &&
                can(PERMISSIONS.billView) && (
                  <Button
                    size="small"
                    onClick={() =>
                      void navigate(
                        `/meter-readings?tab=master&masterLeaseId=${lease.id}`,
                      )
                    }
                  >
                    总表抄表
                  </Button>
                )}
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
            <span>当前房东</span>
            <b>{activeContract?.landlord.name ?? '未签约'}</b>
          </div>
          <div>
            <span>上游周期成本</span>
            <b>
              {activeContract ? money(activeContract.rentAmount) : '未签约'}
            </b>
          </div>
          <div>
            <span>创建时间</span>
            <b>{date(apartment.createdAt)}</b>
          </div>
        </section>
      )}
      <ApartmentDeliveryActions apartment={apartment} onSaved={changed} />
      {apartment.status === 'DRAFT' && can(PERMISSIONS.masterLeaseManage) && (
        <footer className="bottom-action">
          <Button block color="primary" onClick={() => setLeaseOpen(true)}>
            发起拿房签约
          </Button>
        </footer>
      )}
      <RoomBatchForm
        apartmentId={apartment.id}
        open={roomsOpen}
        onClose={() => setRoomsOpen(false)}
        onSaved={changed}
      />
      <MasterLeaseForm
        apartmentId={apartment.id}
        open={leaseOpen}
        onClose={() => setLeaseOpen(false)}
        onSaved={changed}
      />
    </div>
  );
}
