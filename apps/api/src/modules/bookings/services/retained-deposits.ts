import dayjs from 'dayjs';
import {
  And,
  Between,
  EntityManager,
  In,
  IsNull,
  Not,
  LessThan,
} from 'typeorm';
import { Booking } from '../entities/booking.entity';
/** 到期次日计入收入，排除已退还和已经转为签约收款的定金。 */

export function retainedBookingDeposits(
  manager: Pick<EntityManager, 'getRepository'>,
  roomIds: string[],
  start: Date,
  end: Date,
  today: string,
) {
  return manager.getRepository(Booking).find({
    select: { roomId: true, depositAmount: true },
    where: {
      roomId: In(roomIds),
      depositAmount: Not(IsNull()),
      refundedAt: IsNull(),
      paymentId: IsNull(),
      checkInDate: And(
        Between(
          dayjs.utc(start).subtract(1, 'day').format('YYYY-MM-DD'),
          dayjs.utc(end).subtract(2, 'day').format('YYYY-MM-DD'),
        ),
        LessThan(today),
      ),
    },
  });
}
