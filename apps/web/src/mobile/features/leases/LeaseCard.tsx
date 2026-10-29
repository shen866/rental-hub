import { Button } from 'antd-mobile';
import { PhonebookOutline, RightOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import type { Bill, Lease } from '@rental-hub/api-client';
import { leaseStatus } from '../../data/RentalDataContext';
import { date, money } from '../../lib/format';
import { Status } from '../../components/UI';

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
            <small>{lease.tenant.phone}</small>
          </span>
          <Status>{leaseStatus(lease)}</Status>
        </span>
        <span className="lease-room">
          <strong>
            {lease.room.apartment.name} · {lease.room.roomNo}
          </strong>
          <RightOutline />
        </span>
        <span className="lease-date">
          {date(lease.startDate)} — {date(lease.endDate)}
        </span>
      </Button>
      <div className="lease-card-actions">
        <a
          href={`tel:${lease.tenant.phone}`}
          aria-label={`致电 ${lease.tenant.name}`}
        >
          <PhonebookOutline /> 联系租客
        </a>
        {bill && pending > 0 ? (
          <Button color="primary" size="small" onClick={() => onPay(bill)}>
            收款 {money(pending)}
          </Button>
        ) : (
          <span className="lease-settled">当前账单已结清</span>
        )}
      </div>
    </article>
  );
}
