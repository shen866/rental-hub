import { CalendarOutline, EditSOutline, StopOutline } from 'antd-mobile-icons';
import { Button, Tag, Card, Dialog } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import type { Booking } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import statusStyles from '../../styles/status-tag.module.css';
import layoutStyles from '../../styles/layout.module.css';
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
          name: booking.contactName,
          phone: booking.phone,
        },
      },
    });
  }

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
        {booking.roomLabel && (
          <p className={styles.bookingNote}>房间：{booking.roomLabel}</p>
        )}
        {booking.checkInDate && (
          <p className={styles.bookingNote}>入住日期：{booking.checkInDate}</p>
        )}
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
            {canSign && (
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
