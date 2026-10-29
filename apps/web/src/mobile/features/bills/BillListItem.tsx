import { Button } from 'antd-mobile';
import { CalendarOutline } from 'antd-mobile-icons';
import type { Bill } from '@rental-hub/api-client';
import { billStatus, outstanding } from '../../data/RentalDataContext';
import { date, money, period } from '../../lib/format';
import { Status } from '../../components/UI';

export default function BillListItem({
  bill,
  onClick,
}: {
  bill: Bill;
  onClick: () => void;
}) {
  const status = billStatus(bill);
  const itemName =
    bill.items.map((item) => item.name).join(' + ') || bill.name || '周期账单';
  return (
    <Button
      fill="none"
      className={`bill-list-item ${status === '逾期' ? 'overdue' : ''}`}
      onClick={onClick}
    >
      <span className="bill-list-icon">
        <CalendarOutline />
        <small>账单</small>
      </span>
      <span className="bill-list-copy">
        <strong>
          {bill.lease.room.roomNo} · {bill.lease.tenant.name}
        </strong>
        <small>
          {period(bill.billingDate)} · {itemName}
        </small>
        <small>
          {bill.status === 'PAID'
            ? `${date(bill.billingDate)} 已结清`
            : `${date(bill.dueDate)} 到期`}
        </small>
      </span>
      <span className="bill-list-amount">
        <strong>
          {money(bill.status === 'PAID' ? bill.totalAmount : outstanding(bill))}
        </strong>
        <Status>{status}</Status>
      </span>
    </Button>
  );
}
