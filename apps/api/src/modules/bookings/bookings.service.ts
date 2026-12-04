import { businessToday } from '../../common/utils/date.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { PaymentsService } from '../bills';
import { RoomLifecycleService, RoomsService } from '../apartments';
import { RoomStatus, type Room } from '../apartments/entities/room.entity';
import { Raw, Or, EntityManager, ILike, IsNull, Repository } from 'typeorm';
import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';
import { paginate } from '../../common/utils/paginate';
import { CreateBookingDto } from './dto/create-booking.dto';
import { Booking } from './entities/booking.entity';

@Injectable()
export class BookingsService {
  constructor(
    @InjectRepository(Booking)
    private readonly bookings: Repository<Booking>,
    private readonly rooms: RoomsService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly payments: PaymentsService,
  ) {}

  /** 按预订状态与联系人信息筛选后分页。 */
  list({ page, pageSize, status, keyword }: ListBookingsQueryDto) {
    const where =
      status === 'OPEN'
        ? {
            closedAt: IsNull(),
            checkInDate: Or(
              IsNull(),
              Raw(
                (alias) =>
                  `${alias} >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date`,
              ),
            ),
          }
        : {};
    const term = keyword?.trim();
    const match = ILike(`%${term}%`);
    return paginate(
      this.bookings,
      {
        where: term
          ? [
              { ...where, contactName: match },
              { ...where, phone: match },
              { ...where, note: match },
            ]
          : where,
        order: { createdAt: 'DESC', id: 'DESC' },
      },
      page,
      pageSize,
    );
  }

  /** 实收登记与房间锁定同事务提交，重试同一次收款返回原预订。 */
  async create(dto: CreateBookingDto, userId: string) {
    const note = dto.note?.trim() || null;
    return this.bookings.manager.transaction(async (manager) => {
      const bookings = manager.getRepository(Booking);
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))',
        [dto.requestId],
      );
      const existing = await bookings.findOneBy({ id: dto.requestId });
      if (existing) {
        if (
          existing.roomId !== dto.roomId ||
          existing.contactName !== dto.contactName ||
          existing.phone !== dto.phone ||
          existing.checkInDate !== dto.checkInDate ||
          existing.depositAmount !== dto.depositAmount ||
          existing.depositMethod !== dto.depositMethod ||
          existing.recordedById !== userId ||
          existing.note !== note
        )
          throw new ConflictException('该收款编号已用于其他预订信息');
        return existing;
      }
      await this.roomLifecycle.lockRoom(manager, dto.roomId);
      if (dto.checkInDate < businessToday())
        throw new BadRequestException('入住日期不能早于今天');
      const {
        items: [room],
      } = await this.rooms.listOptions(
        {
          roomId: dto.roomId,
          status: RoomStatus.VACANT,
          availableFrom: dto.checkInDate,
          pageSize: 1,
        },
        manager,
      );
      if (!room)
        throw new BadRequestException('该房间当前不可预订，请重新选择空房');
      return bookings.save(
        bookings.create({
          id: dto.requestId,
          contactName: dto.contactName,
          phone: dto.phone,
          roomId: room.id,
          roomLabel: `${room.apartmentName} · ${room.roomNo}`,
          checkInDate: dto.checkInDate,
          note,
          closedAt: null,
          depositAmount: dto.depositAmount,
          depositMethod: dto.depositMethod,
          recordedById: userId,
          depositPaidAt: new Date(),
          paymentId: null,
        }),
      );
    });
  }

  /** 补齐所有到期预订，包括服务停机期间错过的入住时间。 */
  @Cron('* * * * *')
  async cancelExpired() {
    await this.bookings
      .createQueryBuilder()
      .update()
      .set({
        closedAt: () =>
          `("checkInDate" + 1)::timestamp AT TIME ZONE 'Asia/Shanghai'`,
      })
      .where(
        `"closedAt" IS NULL AND "checkInDate" < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date`,
      )
      .execute();
  }

  /** 锁定并结束来源预订；有实收定金时只能签预订房间。 */
  async closeForSigning(manager: EntityManager, id: string, room: Room) {
    const bookings = manager.getRepository(Booking);
    const booking = await bookings.findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      !booking ||
      booking.closedAt ||
      (booking.checkInDate && booking.checkInDate < businessToday())
    )
      throw new ConflictException('预订已结束或已到期，请返回预订列表');
    if (booking.depositAmount !== null && booking.roomId !== room.id)
      throw new ConflictException('定金仅可转入预订房间的租约');
    await bookings.update(id, {
      closedAt: new Date(),
      roomId: room.id,
      roomLabel: `${room.apartment.name} · ${room.roomNo}`,
    });
    return booking;
  }

  /** 出账后将原定金按实收日期和方式核销，关联流水与签约一起提交。 */
  async applyDeposit(
    manager: EntityManager,
    booking: Booking,
    leaseId: string,
  ) {
    if (
      !booking.depositAmount ||
      !booking.depositMethod ||
      !booking.recordedById ||
      !booking.depositPaidAt
    )
      return;
    const [payment] = await this.payments.recordLeasePayment(
      leaseId,
      booking.recordedById,
      {
        amount: booking.depositAmount,
        method: booking.depositMethod,
        paidAt: booking.depositPaidAt,
        note: '预订定金转入',
      },
      manager,
    );
    await manager
      .getRepository(Booking)
      .update(booking.id, { paymentId: payment.id });
  }

  /** 历史意向可手动结束，已收定金的预订由签约或到期结转。 */
  async close(id: string) {
    const result = await this.bookings.update(
      { id, closedAt: IsNull(), depositAmount: IsNull() },
      { closedAt: new Date() },
    );
    if (result.affected) return;
    const booking = await this.bookings.findOneBy({ id });
    if (!booking) throw new NotFoundException('预订不存在');
    if (!booking.closedAt)
      throw new ConflictException('已收取定金，请从该预订签约或等待到期');
  }
}
