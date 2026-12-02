import { businessToday } from '../../common/utils/date.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { RoomsService } from '../apartments';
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

  /** 验证入住时间和房间，并保存登记时的房间名称。 */
  async create(dto: CreateBookingDto) {
    const { checkInDate } = dto;
    if (checkInDate < businessToday())
      throw new BadRequestException('入住日期不能早于今天');
    const {
      items: [room],
    } = await this.rooms.listOptions({
      roomId: dto.roomId,
      status: RoomStatus.VACANT,
      availableFrom: checkInDate,
      pageSize: 1,
    });
    if (!room)
      throw new BadRequestException('该房间当前不可预订，请重新选择空房');
    return this.bookings.save(
      this.bookings.create({
        contactName: dto.contactName,
        phone: dto.phone,
        roomId: room.id,
        roomLabel: `${room.apartmentName} · ${room.roomNo}`,
        checkInDate,
        note: dto.note?.trim() || null,
        closedAt: null,
      }),
    );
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

  /** 签约成功时记录实际所选房间并结束预订，签约失败时两项修改一起回滚。 */
  async closeForSigning(manager: EntityManager, id: string, room: Room) {
    const result = await manager.getRepository(Booking).update(
      {
        id,
        closedAt: IsNull(),
        checkInDate: Or(
          IsNull(),
          Raw(
            (alias) =>
              `${alias} >= (clock_timestamp() AT TIME ZONE 'Asia/Shanghai')::date`,
          ),
        ),
      },
      {
        closedAt: new Date(),
        roomId: room.id,
        roomLabel: `${room.apartment.name} · ${room.roomNo}`,
      },
    );
    if (!result.affected)
      throw new ConflictException('预订已结束或已到期，请返回预订列表');
  }

  /** 重复结束同一预订时保留原结束时间。 */
  async close(id: string) {
    const result = await this.bookings.update(
      { id, closedAt: IsNull() },
      { closedAt: new Date() },
    );
    if (!result.affected && !(await this.bookings.existsBy({ id })))
      throw new NotFoundException('预订不存在');
  }
}
