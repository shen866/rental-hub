import { bookingsControllerHistory } from '@rental-hub/api-client';
import { methods, OperationError } from '../../../components/business';
import { Info, Note } from '../../../components/ui';
import { money } from '../../../lib/money';
import { useRead } from '../../../auth/useRead';
import { localTime, type ProspectProps } from './prospectData';

/** 仅读取当前预订的办理事件。 */
export function BookingHistory({
  apartmentId,
  booking,
}: Pick<ProspectProps, 'booking'> & { apartmentId: string }) {
  const history = useRead(
    apartmentId,
    ['booking-history', booking?.id],
    (r) => bookingsControllerHistory(booking.id, r),
    !!booking,
  );
  if (!booking) return <Note>记录已变化，请重新选择。</Note>;
  return (
    <div>
      <Info label="登记预订">
        {localTime(booking.createdAt).replace('T', ' ')}
      </Info>
      {booking.depositPaidAt && (
        <Info label="实收定金">
          {money(booking.depositAmount)} · {methods[booking.depositMethod]}
        </Info>
      )}
      <OperationError error={history.error} />
      {history.data?.map((event) => (
        <Info
          label={event.action === 'booking.change' ? '修改预订' : '退还定金'}
          key={event.id}
        >
          {localTime(event.createdAt).replace('T', ' ')}
          {event.previous && event.checkInDate && (
            <p>
              {event.previous} → {event.checkInDate}
            </p>
          )}
          {event.note && <p>{event.note}</p>}
        </Info>
      ))}
    </div>
  );
}
