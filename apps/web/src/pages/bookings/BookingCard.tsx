import { CalendarOutline, EditSOutline, StopOutline } from 'antd-mobile-icons';
import { Button, Tag, Card, Dialog } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import type { Booking } from '@rental-hub/api-client';
import { businessToday, formatMoney } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';

/** 预订卡片突出联系人、跟进状态和备注，结束预订通过明确标注的操作入口办理。 */
export default function BookingCard({
  booking,
  canManage,
  canSign,
  onClose,
}: {
  booking: Booking;
  canManage: boolean;
  canSign: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const expired =
    !!booking.checkInDate && booking.checkInDate < businessToday();
  const open = !booking.closedAt && !expired;
  const paid = booking.depositAmount != null;
  const canClose = canManage && open && !paid;
  const status = booking.paymentId
    ? '已转租约付款'
    : paid
      ? open
        ? '已收定金待签约'
        : '到期未签约 · 定金不退'
      : open
        ? '历史意向'
        : '已结束';

  const details = [
    { label: '房间', value: booking.roomLabel },
    { label: '入住日期', value: booking.checkInDate },
    {
      label: '实收定金',
      value: paid ? formatMoney(booking.depositAmount) : null,
    },
    {
      label: '收款方式',
      value:
        paid && booking.depositMethod
          ? paymentMethodLabels[booking.depositMethod]
          : null,
    },
  ].filter(({ value }) => value);

  const confirmClose = async () => {
    if (
      await Dialog.confirm({
        content: `结束“${booking.contactName ?? '历史预订'}”的预订？`,
        confirmText: '结束预订',
      })
    )
      onClose();
  };

  /** 签约时携带预订联系人，已选房间时同时带入入住日期。 */
  function openSigning() {
    const target = booking.roomId
      ? {
          pathname: `/rooms/${booking.roomId}/lease/new`,
          search: booking.checkInDate
            ? `?availableFrom=${booking.checkInDate}`
            : '',
        }
      : '/rooms';
    void navigate(target, {
      state: {
        bookingContact: {
          id: booking.id,
          depositAmount: booking.depositAmount,
          name: booking.contactName,
          phone: booking.phone,
        },
      },
    });
  }

  return (
    <Card
      className="scope-booking-card-booking-card [--adm-card-padding-inline:var(--space-12)]
      [--adm-card-body-padding-block:var(--space-8)] inline-full card-frame border border-solid border-line
      rounded-ui-card shadow-ui-card"
    >
      <article>
        <header className="flex items-start gap-2">
          <span className="grid flex-none inline-8 block-8 place-items-center rounded-[11px] bg-surface-info text-primary text-[18px]">
            <CalendarOutline aria-hidden="true" />
          </span>
          <div className="[overflow-wrap:anywhere] flex-1 min-inline-0 [&_p]:mbs-1 [&_p]:text-muted [&_p]:text-ui-meta [&_p]:leading-ui-body">
            <h3>{booking.contactName ?? '历史预订'}</h3>
            <p>{booking.phone ?? '未填写手机号'}</p>
          </div>
          <Tag
            className="status-tag"
            color={mobileStatusColor(open ? 'FOLLOWING' : 'CLOSED')}
            fill="outline"
          >
            {status}
          </Tag>
        </header>
        {details.length > 0 && (
          <dl
            className="grid grid-cols-2 gap-y-1 gap-x-3 [margin:var(--space-8)_0_0] text-ui-meta leading-ui-body
            [&>div]:flex [&>div]:items-baseline [&>div]:flex-wrap [&>div]:gap-x-1 [&_dt]:text-muted [&_dd]:m-0
            [&_dd]:text-ink [&_dd]:tabular-nums [&_dd]:[overflow-wrap:anywhere]"
          >
            {details.map(({ label, value }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {booking.note && (
          <p className="text-muted [overflow-wrap:anywhere] [margin:var(--space-4)_0_0] text-ui-meta leading-ui-body">
            {booking.note}
          </p>
        )}
        {(canClose || (open && canSign)) && (
          <div
            className="[.scope-booking-card-booking-card_&]:mt-2 [.scope-booking-card-booking-card_&]:pt-2 flex flex-wrap
            items-center justify-end gap-2 mt-4 pt-3 [border-top:1px_solid_var(--line)]"
          >
            {canClose && (
              <Button
                size="small"
                fill="outline"
                color="danger"
                onClick={() => void confirmClose()}
              >
                <StopOutline aria-hidden="true" />
                结束预订
              </Button>
            )}
            {open && canSign && (
              <Button
                size="small"
                color="primary"
                fill="outline"
                onClick={openSigning}
              >
                <EditSOutline aria-hidden="true" />
                签约
              </Button>
            )}
          </div>
        )}
      </article>
    </Card>
  );
}
