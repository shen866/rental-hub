import { Button } from 'antd-mobile';
import { PhonebookOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import type { Bill, Lease } from '@rental-hub/api-client';
import { leaseStatus } from '../../data/RentalDataContext';
import { date, money } from '../../lib/format';
import { Status } from '../../components/UI';

const cycleText = {
  MONTHLY: '月付',
  QUARTERLY: '季付',
  YEARLY: '年付',
} as const;

export default function LeaseCard({
  lease,
  pending,
  bill,
  onPay,
}: {
  lease: Lease;
  pending: number;
  bill?: Bill;
  onPay: (bill: Bill) => void;
}) {
  const navigate = useNavigate();
  return (
    <article className="lease-card">
      <Button
        fill="none"
        className="lease-card-main"
        onClick={() => void navigate(`/leases/${lease.id}`)}
      >
        <span className="lease-head">
          <span>
            <strong>{lease.tenant.name}</strong>
            <small>
              {lease.room.apartment.name} · {lease.room.roomNo}
            </small>
          </span>
          <Status>{leaseStatus(lease)}</Status>
        </span>
        <span className="lease-facts-row">
          <span>
            <small>租期</small>
            <strong>
              {date(lease.startDate)} ~ {date(lease.endDate)}
            </strong>
          </span>
          <span>
            <small>每期租金</small>
            <strong>{money(lease.rentAmount)}</strong>
          </span>
          <span>
            <small>付款方式</small>
            <strong>{cycleText[lease.rentCycle]}</strong>
          </span>
        </span>
        <span className="lease-ref">合同编号 {lease.ref}</span>
      </Button>
      <div className="lease-card-actions">
        <a
          href={`tel:${lease.tenant.phone}`}
          aria-label={`致电 ${lease.tenant.name}`}
        >
          <PhonebookOutline /> 联系租客
        </a>
        <Button
          fill="none"
          size="small"
          onClick={() => void navigate(`/leases/${lease.id}`)}
        >
          查看合同
        </Button>
        {bill && pending > 0 ? (
          <Button color="primary" size="small" onClick={() => onPay(bill)}>
            收租 {money(pending)}
          </Button>
        ) : (
          <span className="lease-settled">暂无待收</span>
        )}
      </div>
    </article>
  );
}
