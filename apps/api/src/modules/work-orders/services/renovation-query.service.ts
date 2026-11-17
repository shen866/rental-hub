import { Injectable } from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  LessThanOrEqual,
  MoreThanOrEqual,
} from 'typeorm';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import {
  WorkOrder,
  WorkOrderStatus,
  WorkOrderType,
} from '../entities/work-order.entity';

/** 只有已开工且施工期重叠的装修工单限制出租，日期包含首尾。 */
@Injectable()
export class RenovationQueryService {
  findOverlapping(
    startDate = businessDateStart(),
    endDate = startDate,
    manager: EntityManager = this.dataSource.manager,
  ) {
    return manager.getRepository(WorkOrder).find({
      where: {
        type: WorkOrderType.RENOVATION,
        status: WorkOrderStatus.IN_PROGRESS,
        startDate: LessThanOrEqual(startOfDay(endDate).format('YYYY-MM-DD')),
        endDate: MoreThanOrEqual(startOfDay(startDate).format('YYYY-MM-DD')),
      },
      relations: { rooms: true },
    });
  }

  constructor(private readonly dataSource: DataSource) {}

  async blockedRoomIds(
    startDate?: Date,
    endDate?: Date,
    manager?: EntityManager,
  ) {
    const orders = await this.findOverlapping(startDate, endDate, manager);
    return [
      ...new Set(orders.flatMap((order) => order.rooms.map((room) => room.id))),
    ];
  }

  async renovatingApartmentIds() {
    const orders = await this.findOverlapping();
    return new Set(orders.map((order) => order.apartmentId));
  }
}
