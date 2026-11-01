import { Button, NoticeBar } from 'antd-mobile';
import { useNavigate, useParams } from 'react-router-dom';
import { useRoomsControllerGetById } from '@rental-hub/api-client';
import { ListState, Metric, SectionTitle, Status } from '../../components/UI';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { leaseStatus, useRentalData } from '../../data/RentalDataContext';
import { date, money } from '../../lib/format';
import { findRoomLease, roomStatusText } from './RoomMatrix';
import RoomTaskActions from './RoomTaskActions';
import './apartment-detail.css';

export default function RoomDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const can = usePermission();
  const { leases } = useRentalData();
  const roomQuery = useRoomsControllerGetById(id, {
    query: { enabled: Boolean(id) },
  });
  const room = roomQuery.data?.data;

  if (roomQuery.isLoading) {
    return (
      <div className="page detail-page">
        <ListState loading />
      </div>
    );
  }
  if (!room) {
    return (
      <div className="page detail-page">
        <ListState
          error={roomQuery.error}
          onRetry={() => void roomQuery.refetch()}
          empty
          emptyText="未找到该房间，可能已删除或无权访问"
        />
      </div>
    );
  }

  const lease = findRoomLease(room.id, leases);
  const status = lease ? leaseStatus(lease) : roomStatusText(room);
  const canSign = room.status === 'VACANT' && !lease;

  return (
    <div className="page detail-page room-detail-page">
      <section className="detail-hero">
        <div className="detail-hero-head">
          <h1>{room.roomNo}</h1>
          <Status>{status}</Status>
        </div>
        <p>
          {room.apartment.name} ·{' '}
          {room.floor ? `${room.floor} 层` : '未设置楼层'}
        </p>
        <div className="detail-metrics">
          <Metric label="户型" value={room.layout || '未设置'} />
          <Metric
            label="面积"
            value={room.area ? `${room.area}㎡` : '未设置'}
          />
          <Metric
            label="挂牌租金"
            value={`${money(room.targetRent ?? 0)}/月`}
          />
        </div>
      </section>

      <section className="fact-section room-context-section">
        <SectionTitle title={lease ? '当前租约' : '房间状态'} />
        {lease ? (
          <div className="room-current-lease">
            <div>
              <strong>{lease.tenant.name}</strong>
              <Status>{leaseStatus(lease)}</Status>
            </div>
            <p>
              {date(lease.startDate)} 至 {date(lease.endDate)} ·{' '}
              {money(lease.rentAmount)}/期
            </p>
          </div>
        ) : (
          <NoticeBar
            color={canSign ? 'info' : 'alert'}
            content={
              canSign
                ? '房间可出租，可发起签约。'
                : `房间当前为${status}，不能发起新签约。`
            }
          />
        )}
        {canSign && !can(PERMISSIONS.leaseManage) && (
          <p className="form-section-note">
            当前角色仅可查看，签约需要租约管理权限。
          </p>
        )}
      </section>

      <RoomTaskActions
        room={room}
        lease={lease}
        onChanged={() => void roomQuery.refetch()}
      />

      <section className="fact-section">
        <SectionTitle title="房间资料" />
        <div>
          <span>所属公寓</span>
          <Button
            fill="none"
            size="mini"
            onClick={() => void navigate(`/apartments/${room.apartmentId}`)}
          >
            {room.apartment.name}
          </Button>
        </div>
        <div>
          <span>房间配置</span>
          <b>
            {room.furnishings.length ? room.furnishings.join('、') : '未设置'}
          </b>
        </div>
        <div>
          <span>创建时间</span>
          <b>{date(room.createdAt)}</b>
        </div>
      </section>
    </div>
  );
}
