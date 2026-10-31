import { Button } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import type { Checkout } from '@rental-hub/api-client';
import { Status } from '../../components/UI';
import { date, money } from '../../lib/format';

const checkoutStatus = {
  INSPECTED: '待结算',
  SETTLED: '已结算',
  VOID: '已作废',
} as const;

export default function CheckoutCard({
  checkout,
  depositBalance = 0,
  onClick,
  onSettle,
}: {
  checkout: Checkout;
  depositBalance?: number;
  onClick: () => void;
  onSettle?: () => void;
}) {
  const lease = checkout.lease;
  const title = lease
    ? `${lease.tenant.name} · ${lease.room.roomNo}`
    : `${checkout.masterLease?.apartment?.name ?? ''} · ${checkout.masterLease?.landlord?.name ?? ''}`;
  const description = lease
    ? `${lease.room.apartment.name} · 退租日期 ${date(checkout.terminateDate ?? lease.endDate)}`
    : `房东退房 · ${date(checkout.terminateDate)}`;

  return (
    <article className="checkout-card">
      <Button
        fill="none"
        className="checkout-card-main"
        aria-label={`查看${title}结算详情`}
        onClick={onClick}
      >
        <span>
          <span className="checkout-top">
            <strong className="checkout-card-title">{title}</strong>
            <span className="checkout-card-status">
              <Status>{checkoutStatus[checkout.status]}</Status>
              <RightOutline />
            </span>
          </span>
          <span className="checkout-card-meta">{description}</span>
          {lease && (
            <span className="settlement-preview">
              <span>
                <span>当前押金余额</span>
                <b>{money(depositBalance)}</b>
              </span>
              <span>
                <span>已定损扣款</span>
                <b>{money(checkout.damageDeduction)}</b>
              </span>
            </span>
          )}
        </span>
      </Button>
      {onSettle && (
        <div className="checkout-card-actions">
          <Button block color="primary" onClick={onSettle}>
            办理结算
          </Button>
        </div>
      )}
    </article>
  );
}
