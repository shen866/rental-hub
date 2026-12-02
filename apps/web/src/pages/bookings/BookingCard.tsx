import { CalendarOutline, StopOutline } from 'antd-mobile-icons';
import { Button, Tag, Card, Dialog } from 'antd-mobile';
import type { Booking } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import statusStyles from '../../styles/status-tag.module.css';
import layoutStyles from '../../styles/layout.module.css';
import styles from './BookingCard.module.css';

/** 预订卡片突出联系人、跟进状态和备注，结束预订通过明确标注的操作入口办理。 */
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

  const confirmClose = async () => {
    if (
      await Dialog.confirm({
        content: `结束“${booking.contactName ?? '历史预订'}”的预订？`,
        confirmText: '结束预订',
      })
    )
      onClose();
  };

  return (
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
          <Tag
            className={statusStyles.statusTag}
            color={mobileStatusColor(booking.closedAt ? 'CLOSED' : 'FOLLOWING')}
            fill="outline"
          >
            {booking.closedAt ? '已结束' : '跟进中'}
          </Tag>
        </header>
        {booking.note && <p className={styles.bookingNote}>{booking.note}</p>}
        {canClose && (
          <div className={layoutStyles.cardActions}>
            <Button
              size="small"
              fill="outline"
              color="danger"
              onClick={() => void confirmClose()}
            >
              <StopOutline aria-hidden="true" />
              结束预订
            </Button>
          </div>
        )}
      </article>
    </Card>
  );
}
