import { ActionSheet, Card, Tag } from 'antd-mobile';
import { CalendarOutline, RightOutline } from 'antd-mobile-icons';
import type { Booking } from '@rental-hub/api-client';
import styles from './BookingCard.module.css';

/** 预订卡片突出联系人、跟进状态和备注，管理操作收进动作面板。 */
export default function BookingCard({
  booking,
  canManage,
  onClose,
}: {
  booking: Booking;
  canManage: boolean;
  onClose: () => void;
}) {
  const canClose = canManage && !booking.closedAt;

  const openActions = () => {
    let shouldClose = false;
    ActionSheet.show({
      extra: booking.contactName ?? '历史预订',
      cancelText: '取消',
      closeOnAction: true,
      actions: [{ key: 'close', text: '结束预订', danger: true }],
      onAction: () => {
        shouldClose = true;
      },
      afterClose: () => {
        if (shouldClose) onClose();
      },
    });
  };

  const card = (
    <Card className={styles.bookingCard} bodyClassName={styles.cardBody}>
      <article>
        <header className={styles.cardHeader}>
          <span className={styles.bookingIcon}>
            <CalendarOutline aria-hidden="true" />
          </span>
          <div className={styles.bookingIdentity}>
            <h3>{booking.contactName ?? '历史预订'}</h3>
            <p>{booking.phone ?? '未填写手机号'}</p>
          </div>
          <Tag color={booking.closedAt ? 'default' : 'primary'}>
            {booking.closedAt ? '已结束' : '跟进中'}
          </Tag>
          {canClose && <RightOutline aria-hidden="true" />}
        </header>
        {booking.note && <p className={styles.bookingNote}>{booking.note}</p>}
      </article>
    </Card>
  );

  if (!canClose) return card;

  return (
    <div
      className={styles.clickable}
      role="button"
      tabIndex={0}
      aria-label={`处理预订 ${booking.contactName ?? '历史预订'}`}
      aria-haspopup="dialog"
      onClick={openActions}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openActions();
        }
      }}
    >
      {card}
    </div>
  );
}
