import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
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

  list({ page, pageSize, status }: ListBookingsQueryDto) {
    return paginate(
      this.bookings,
      {
        where: status === 'OPEN' ? { closedAt: IsNull() } : {},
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
