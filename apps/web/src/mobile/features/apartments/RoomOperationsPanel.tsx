import { Button } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import type { Apartment, Bill } from '@rental-hub/api-client';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { Metric, SectionTitle } from '../../components/UI';
import { billStatus, outstanding } from '../../data/RentalDataContext';
import { money } from '../../lib/format';

/** 展示当前公寓经营指标，并承接租客侧签约、分表抄表和账单任务。 */
export default function RoomOperationsPanel({
  apartment,
  bills,
  onSelectVacant,
}: {
  apartment: Apartment;
  bills: Bill[];
  onSelectVacant: () => void;
}) {
  const navigate = useNavigate();
  const can = usePermission();
  const rooms = apartment.rooms;
  const occupied = rooms.filter((room) => room.status === 'OCCUPIED').length;
  const vacant = rooms.filter((room) => room.status === 'VACANT').length;
  const apartmentBills = bills.filter(
    (bill) =>
      bill.lease.room.apartmentId === apartment.id &&
      !['VOID', 'WRITTEN_OFF'].includes(bill.status),
  );
  const pending = apartmentBills.reduce(
    (total, bill) => total + outstanding(bill),
    0,
  );
  const overdue = apartmentBills
    .filter((bill) => billStatus(bill) === '逾期')
    .reduce((total, bill) => total + outstanding(bill), 0);
  const operating = apartment.status === 'DELIVERED';

  return (
    <section className="object-actions room-operation-panel">
      <SectionTitle title="经营概况" />
      <div className="detail-metrics room-operation-metrics">
        <Metric label="在租 / 房间" value={`${occupied} / ${rooms.length}`} />
        <Metric label="空置房间" value={`${vacant} 间`} />
        <Metric label="当前待收" value={money(pending)} />
        <Metric label="逾期金额" value={money(overdue)} />
      </div>
      <div className="object-action-grid room-operation-actions">
        {operating && vacant > 0 && can(PERMISSIONS.leaseManage) && (
          <Button color="primary" onClick={onSelectVacant}>
            选择空房签约
          </Button>
        )}
        {can(PERMISSIONS.billView) && (
          <Button
            onClick={() =>
              void navigate(`/meter-readings?apartmentId=${apartment.id}`)
            }
          >
            分表抄表
          </Button>
        )}
        {can(PERMISSIONS.billView) && (
          <Button
            onClick={() => void navigate(`/bills?apartmentId=${apartment.id}`)}
          >
            公寓账单
          </Button>
        )}
      </div>
      {operating && vacant > 0 && can(PERMISSIONS.leaseManage) && (
        <p className="form-section-note">
          先筛选空置房间，再进入房间详情发起签约。
        </p>
      )}
      {operating && vacant === 0 && (
        <p className="form-section-note">
          当前没有空置房间，新签约需等待退租整备完成。
        </p>
      )}
      {!operating && (
        <p className="form-section-note">
          公寓尚未进入经营状态，当前仅查看房间和历史业务。
        </p>
      )}
    </section>
  );
}
