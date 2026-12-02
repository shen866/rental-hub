import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, IsNull, Repository } from 'typeorm';
import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';
import { paginate } from '../../common/utils/paginate';
import { CreateBookingDto } from './dto/create-booking.dto';
import { Booking } from './entities/booking.entity';

@Injectable()
export class BookingsService {
  constructor(
    @InjectRepository(Booking)
    private readonly bookings: Repository<Booking>,
  ) {}

  /** 按预订状态与联系人信息筛选后分页。 */
  list({ page, pageSize, status, keyword }: ListBookingsQueryDto) {
    const where = status === 'OPEN' ? { closedAt: IsNull() } : {};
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

  create(dto: CreateBookingDto) {
    return this.bookings.save(
      this.bookings.create({
        contactName: dto.contactName,
        phone: dto.phone?.trim() || null,
        note: dto.note?.trim() || null,
        closedAt: null,
      }),
    );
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
