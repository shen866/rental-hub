import { CalendarOutline, EditSOutline, StopOutline } from 'antd-mobile-icons';
import { Button, Tag, Card, Dialog } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import type { Booking } from '@rental-hub/api-client';
import { businessToday, formatMoney } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';
import statusStyles from '../../styles/status-tag.module.css';
import styles from './BookingCard.module.css';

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
    <Card className={styles.bookingCard}>
      <article>
        <header className={styles.cardHeader}>
          <span className={styles.bookingIcon}>
            <CalendarOutline aria-hidden="true" />
          </span>
          <div className={styles.bookingIdentity}>
            <h3>{booking.contactName ?? '历史预订'}</h3>
            <p>{booking.phone ?? '未填写手机号'}</p>
          </div>
          <Tag
            className={statusStyles.statusTag}
            color={mobileStatusColor(open ? 'FOLLOWING' : 'CLOSED')}
            fill="outline"
          >
            {status}
          </Tag>
        </header>
        {details.length > 0 && (
          <dl className={styles.details}>
            {details.map(({ label, value }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {booking.note && <p className={styles.bookingNote}>{booking.note}</p>}
        {(canClose || (open && canSign)) && (
          <div className={styles.actions}>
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
