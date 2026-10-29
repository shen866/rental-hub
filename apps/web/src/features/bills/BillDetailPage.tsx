import { Button } from 'antd-mobile';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useBillsControllerGetById } from '@rental-hub/api-client';
import {
  DetailHeader,
  ListState,
  SectionTitle,
  Status,
} from '../../components/UI';
import {
  billStatus,
  outstanding,
  useRentalData,
} from '../../data/RentalDataContext';
import { date, money, period } from '../../lib/format';
import PaymentSheet from './PaymentSheet';
import BillActions from './BillActions';
import BillHistory from './BillHistory';

export default function BillDetailPage() {
  const { id = '' } = useParams();
  const { leases, refresh } = useRentalData();
  const [paying, setPaying] = useState(false);
  const billQuery = useBillsControllerGetById(id);
  const bill = billQuery.data?.status === 200 ? billQuery.data.data : undefined;
  const lease = leases.find((item) => item.id === bill?.leaseId);

  if (!bill)
    return (
      <div className="page">
        <DetailHeader title="账单详情" />
        <ListState
          loading={billQuery.isLoading}
          error={billQuery.error}
          onRetry={() => void billQuery.refetch()}
        />
        {!billQuery.isLoading && !billQuery.isError && (
          <p className="empty-note">未找到该账单</p>
        )}
      </div>
    );

  const remaining = outstanding(bill);
  const payable =
    remaining > 0 &&
    ['UNPAID', 'UNVERIFIED', 'REFUND_PENDING'].includes(bill.status);
  return (
    <div className="page detail-page">
      <DetailHeader title="账单详情" />
      <section
        className={`invoice-hero ${billStatus(bill) === '逾期' ? 'invoice-overdue' : ''}`}
      >
        <Status>{billStatus(bill)}</Status>
        <span>{period(bill.billingDate)}账单</span>
        <strong>
          {money(bill.status === 'PAID' ? bill.totalAmount : remaining)}
        </strong>
        <p>
          {bill.status === 'PAID' ? '已完成收款' : `${date(bill.dueDate)} 到期`}
        </p>
      </section>
      <section className="invoice-info">
        <h3>
          {lease
            ? `${lease.tenant.name} · ${lease.room.apartment.name} ${lease.room.roomNo}`
            : (bill.name ?? bill.ref)}
        </h3>
        <div>
          <span>账单编号</span>
          <b>{bill.ref}</b>
        </div>
        <div>
          <span>出账日期</span>
          <b>{date(bill.billingDate)}</b>
        </div>
        <div>
          <span>应收合计</span>
          <b>{money(bill.confirmedAmount)}</b>
        </div>
        <div>
          <span>已收金额</span>
          <b>{money(bill.paidAmount)}</b>
        </div>
      </section>
      <section className="fee-section">
        <SectionTitle title="费用明细" />
        {bill.items.map((item) => (
          <div key={item.id}>
            <span>{item.name}</span>
            <b>{money(item.amount)}</b>
          </div>
        ))}
        <div className="fee-total">
          <span>待收合计</span>
          <b>{money(remaining)}</b>
        </div>
      </section>
      <section className="fee-section">
        <SectionTitle title="收款与退付流水" />
        {bill.payments.length ? (
          bill.payments.map((payment) => (
            <div key={payment.id}>
              <span>
                {date(payment.paidAt)} · {payment.method}
                {payment.reversedAt
                  ? ' · 已撤销'
                  : payment.reversalOfId
                    ? ' · 撤销流水'
                    : ''}
              </span>
              <b>{money(payment.amount)}</b>
            </div>
          ))
        ) : (
          <p>暂无流水</p>
        )}
      </section>
      <BillActions
        bill={bill}
        onChanged={() => {
          void billQuery.refetch();
          void refresh();
        }}
      />
      <BillHistory billId={bill.id} />
      {payable && (
        <section className="invoice-actions">
          <Button block color="primary" onClick={() => setPaying(true)}>
            登记收款
          </Button>
        </section>
      )}
      <p className="safe-note">
        收款后按账期自动分摊销账，所有流水均保留业务记录。
      </p>
      <PaymentSheet
        bill={paying ? bill : null}
        onClose={() => setPaying(false)}
      />
    </div>
  );
}
