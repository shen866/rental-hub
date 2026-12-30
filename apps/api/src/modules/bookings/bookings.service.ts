import type { ReserveRoomDto } from './dto/change-booking.dto';
import { AuditService } from '../audit';
import type {
  ChangeBookingDto,
  RefundBookingDto,
} from './dto/change-booking.dto';
import { requestRecordId } from '../../shared/database/request-record';
import {
  businessContext,
  runningApartments,
  systemContext,
} from '../../shared/database/business-context';
import { diagnostic } from '../../common/utils/diagnostic';
import { businessToday } from '../../common/utils/date.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { RoomLifecycleService, RoomsService } from '../rental-properties';
import { RoomStatus, type Room } from '../apartments/entities/room.entity';
import { Raw, Or, EntityManager, ILike, IsNull, Repository } from 'typeorm';
import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';
import { paginate } from '../../common/utils/paginate';
import { CreateBookingDto } from './dto/create-booking.dto';
import { Booking } from './entities/booking.entity';

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);
  constructor(
    @InjectRepository(Booking)
    private readonly bookings: Repository<Booking>,
    private readonly rooms: RoomsService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly audit: AuditService,
  ) {}

  async history(id: string) {
    if (!(await this.bookings.existsBy({ id })))
      throw new NotFoundException('预订不存在');
    return this.audit.bookingEvents(id);
  }

  /** 按预订状态与联系人信息筛选后分页。 */
  list({
    page,
    pageSize,
    status,
    keyword,
    bookingId,
    requestId,
  }: ListBookingsQueryDto) {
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
    if (bookingId && requestId)
      throw new BadRequestException('预订编号和请求号只能选一个查询');
    const matchId = bookingId
      ? { id: bookingId }
      : requestId
        ? {
            id: Raw(
              (alias) =>
                alias +
                ' IN (SELECT "recordId" FROM apartment_request_records WHERE kind=\'bookings\' AND "requestId"=:requestId)',
              { requestId },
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
              { ...where, ...matchId, contactName: match },
              { ...where, ...matchId, phone: match },
              { ...where, ...matchId, note: match },
            ]
          : { ...where, ...matchId },
        order: { createdAt: 'DESC', id: 'DESC' },
      },
      page,
      pageSize,
    );
  }

  /** 仅结束与本次办理对应的同寓、同房、同手机号意向。 */
  async finishVisit(
    manager: EntityManager,
    id: string,
    roomId: string,
    phone: string,
  ) {
    const [, count] = await manager.query<[unknown[], number]>(
      'UPDATE leasing_visits SET "closedAt"=now(),version=version+1 WHERE id=$1 AND "roomId"=$2 AND phone=$3 AND "closedAt" IS NULL',
      [id, roomId, phone],
    );
    if (!count)
      throw new ConflictException('来源带看已变化，请核对房间和手机号');
  }
  /** 实收登记与房间锁定同事务提交，重试同一次收款返回原预订。 */
  async create(dto: CreateBookingDto | ReserveRoomDto, userId: string) {
    const paid = 'depositAmount' in dto;
    const depositAmount = paid ? dto.depositAmount : null;
    const depositMethod = paid ? dto.depositMethod : null;
    const note = dto.note?.trim() || null;
    return this.bookings.manager.transaction(async (manager) => {
      const recordId = await requestRecordId(
        manager,
        'bookings',
        dto.requestId,
      );
      const bookings = manager.getRepository(Booking);
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))',
        [recordId],
      );
      const sourceVisitId = dto.visitId?.toLowerCase() ?? null;
      const existing = await bookings
        .createQueryBuilder('booking')
        .addSelect('booking.sourceVisitId')
        .where('booking.id = :recordId', { recordId })
        .getOne();
      if (existing) {
        if (
          existing.sourceVisitId !== sourceVisitId ||
          existing.roomId !== dto.roomId ||
          existing.contactName !== dto.contactName ||
          existing.phone !== dto.phone ||
          existing.checkInDate !== dto.checkInDate ||
          existing.depositAmount !== depositAmount ||
          existing.depositMethod !== depositMethod ||
          existing.recordedById !== (paid ? userId : null) ||
          existing.note !== note
        )
          throw new ConflictException('该收款编号已用于其他预订信息');
        delete existing.sourceVisitId;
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
      if (dto.visitId)
        await this.finishVisit(manager, dto.visitId, dto.roomId, dto.phone);
      const saved = await bookings.save(
        bookings.create({
          id: recordId,
          sourceVisitId,
          contactName: dto.contactName,
          phone: dto.phone,
          roomId: room.id,
          roomLabel: `${room.apartmentName} · ${room.roomNo}`,
          checkInDate: dto.checkInDate,
          note,
          closedAt: null,
          depositAmount,
          withoutDeposit: !paid,
          depositMethod,
          recordedById: paid ? userId : null,
          depositPaidAt: paid ? new Date() : null,
          paymentId: null,
        }),
      );
      delete saved.sourceVisitId;
      return saved;
    });
  }

  /** 修改入住日与签约采用房间在前、预订在后的锁顺序。 */
  async change(id: string, input: ChangeBookingDto, actorId: string) {
    return this.bookings.manager.transaction(async (manager) => {
      const found = await manager.findOneBy(Booking, { id });
      if (!found?.roomId) throw new NotFoundException('未找到预订房间');
      await this.roomLifecycle.lockRoom(manager, found.roomId);
      const booking = await manager.findOne(Booking, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !booking ||
        booking.roomId !== found.roomId ||
        booking.closedAt ||
        booking.revision !== input.revision ||
        (booking.checkInDate && booking.checkInDate < businessToday())
      )
        throw new ConflictException('预订已变化，请重新核对');
      if (input.checkInDate < businessToday())
        throw new BadRequestException('入住日期不能早于今天');
      if (booking.checkInDate !== input.checkInDate) {
        const options = await this.rooms.listOptions(
          {
            roomId: found.roomId,
            bookingId: id,
            status: RoomStatus.VACANT,
            availableFrom: input.checkInDate,
            pageSize: 1,
          },
          manager,
        );
        if (!options.items.length)
          throw new ConflictException('该日期房间不可预订');
      }
      await manager.update(Booking, id, {
        contactName: input.contactName,
        phone: input.phone,
        checkInDate: input.checkInDate,
        note: input.note?.trim() || null,
        revision: input.revision + 1,
      });
      await this.audit.record(
        {
          actorId,
          action: 'booking.change',
          targetId: id,
          details: {
            previous: booking.checkInDate,
            note: input.note?.trim(),
            checkInDate: input.checkInDate,
          },
        },
        manager,
      );
      return { success: true };
    });
  }

  /** 原路全额退款只登记一次，退款与关闭预订、审计同事务完成。 */
  async refund(id: string, input: RefundBookingDto, actorId: string) {
    return this.bookings.manager.transaction(async (manager) => {
      const booking = await manager.findOne(Booking, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!booking) throw new NotFoundException('预订不存在');
      if (
        booking.revision !== input.revision ||
        booking.depositAmount !== input.amount
      )
        throw new ConflictException('定金或预订已变化，请重新核对');
      if (booking.refundedAt) return { success: true };
      if (
        booking.closedAt ||
        booking.paymentId ||
        !booking.checkInDate ||
        booking.checkInDate < businessToday()
      )
        throw new ConflictException('已结束的预订不能退款');
      const now = new Date();
      await manager.update(Booking, id, {
        closedAt: now,
        refundedAt: now,
        refundedById: actorId,
      });
      await this.audit.record(
        {
          actorId,
          action: 'booking.refund',
          targetId: id,
          details: { amount: input.amount, method: booking.depositMethod },
        },
        manager,
      );
      return { success: true };
    });
  }

  /** 补齐所有到期预订，包括服务停机期间错过的入住时间。 */
  @Cron('* * * * *')
  async runExpiration() {
    if (!businessContext.getStore()) {
      for (const row of await runningApartments(this.bookings.manager)) {
        await businessContext.run(
          systemContext(row.apartmentId, row.accessVersion),
          () => this.runExpiration(),
        );
      }
      return;
    }
    const start = Date.now();
    try {
      const result = await this.cancelExpired();
      this.logger.log(
        `预订到期完成 count=${result.affected} durationMs=${Date.now() - start}`,
      );
    } catch (error) {
      this.logger.error(
        `预订到期失败 durationMs=${Date.now() - start} reason=${diagnostic(error)}`,
      );
    }
  }

  /** 按上海业务日一次性关闭逾期预订。 */
  async cancelExpired() {
    return this.bookings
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

  /** 只预览当前房间可转入的实收定金，签约时仍需加锁复验。 */
  async signingCredit(id: string, room: Room) {
    const booking = await this.bookings.findOneBy({ id });
    this.assertSigningBooking(booking, room);
    return booking.depositAmount ?? 0;
  }

  /** 锁定并结束来源预订；有实收定金时只能签预订房间。 */
  async closeForSigning(manager: EntityManager, id: string, room: Room) {
    const bookings = manager.getRepository(Booking);
    const booking = await bookings.findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    this.assertSigningBooking(booking, room);
    await bookings.update(id, {
      closedAt: new Date(),
      roomId: room.id,
      roomLabel: `${room.apartment.name} · ${room.roomNo}`,
    });
    return booking;
  }

  linkPayment(manager: EntityManager, id: string, paymentId: string) {
    return manager.getRepository(Booking).update(id, { paymentId });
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

  /** 预览和签约使用相同的归属、有效期与收款凭证校验。 */
  private assertSigningBooking(
    booking: Booking | null,
    room: Room,
  ): asserts booking is Booking {
    if (
      !booking ||
      booking.closedAt ||
      (booking.checkInDate && booking.checkInDate < businessToday())
    )
      throw new ConflictException('预订已结束或已到期，请返回预订列表');
    if (
      (booking.withoutDeposit || booking.depositAmount !== null) &&
      booking.roomId !== room.id
    )
      throw new ConflictException('定金仅可转入预订房间的租约');
    if (
      booking.depositAmount &&
      (!booking.depositMethod ||
        !booking.recordedById ||
        !booking.depositPaidAt)
    )
      throw new ConflictException('预订定金收款信息不完整，请先核对');
  }
}
