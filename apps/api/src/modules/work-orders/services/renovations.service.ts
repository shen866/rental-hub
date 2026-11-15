import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { startOfDay } from '../../../common/utils/date.util';
import { Room } from '../../apartments/entities/room.entity';
import { CreateRenovationDto } from '../dto/create-renovation.dto';
import { Renovation, RenovationStatus } from '../entities/renovation.entity';

/** 装修工程写入口；开工与签约共用房间行锁，避免并发绕过禁租。 */
@Injectable()
export class RenovationsService {
  constructor(private readonly dataSource: DataSource) {}

  list(apartmentId?: string) {
    return this.dataSource.getRepository(Renovation).find({
      where: apartmentId ? { apartmentId } : {},
      relations: { apartment: true },
      order: { createdAt: 'DESC' },
    });
  }

  /** 建工程时验证房间归属和日期，保存后需单独开工。 */
  async create(dto: CreateRenovationDto, operatorId: string) {
    if (!dto.title.trim()) throw new BadRequestException('请填写工程名称');
    if (startOfDay(dto.endDate).isBefore(startOfDay(dto.startDate), 'day'))
      throw new BadRequestException('装修结束日不能早于开始日');
    const rooms = await this.dataSource.getRepository(Room).find({
      where: { id: In(dto.roomIds), apartmentId: dto.apartmentId },
    });
    if (rooms.length !== dto.roomIds.length)
      throw new BadRequestException('装修房间必须全部属于所选公寓');
    return this.dataSource.getRepository(Renovation).save({
      ...dto,
      title: dto.title.trim(),
      startDate: startOfDay(dto.startDate).toDate(),
      endDate: startOfDay(dto.endDate).toDate(),
      createdById: operatorId,
    });
  }

  /** 开工时锁定影响房间；维护不改变已有租客的占用状态。 */
  async start(id: string) {
    return this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Renovation);
      const order = await orders.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw new NotFoundException('装修工程不存在');
      if (order.status !== RenovationStatus.PLANNED)
        throw new BadRequestException('仅待开工工程可以开始装修');
      const rooms = await manager.getRepository(Room).find({
        where: { id: In(order.roomIds), apartmentId: order.apartmentId },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (rooms.length !== order.roomIds.length)
        throw new BadRequestException('部分装修房间已删除');
      await orders.update(id, { status: RenovationStatus.IN_PROGRESS });
      return orders.findOneByOrFail({ id });
    });
  }

  /** 完工/取消只结束工程限制，不覆写房间的租客占用状态。 */
  async finish(
    id: string,
    status: RenovationStatus.COMPLETED | RenovationStatus.CANCELLED,
  ) {
    const orders = this.dataSource.getRepository(Renovation);
    const allowed =
      status === RenovationStatus.COMPLETED
        ? [RenovationStatus.IN_PROGRESS]
        : [RenovationStatus.PLANNED, RenovationStatus.IN_PROGRESS];
    const result = await orders.update({ id, status: In(allowed) }, { status });
    if (!result.affected)
      throw new BadRequestException('工程当前状态不允许此操作');
    return orders.findOneByOrFail({ id });
  }
}
