import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { WorkOrder, WorkOrderStatus } from '../entities/work-order.entity';

/** 标记影响出租的工单在完成前持续限制关联房间新签约。 */
@Injectable()
export class WorkOrderAvailabilityService {
  constructor(private readonly dataSource: DataSource) {}

  findActive(manager: EntityManager = this.dataSource.manager) {
    return manager.getRepository(WorkOrder).find({
      where: {
        affectsRental: true,
        status: In([
          WorkOrderStatus.IN_PROGRESS,
          WorkOrderStatus.PENDING_ACCEPTANCE,
        ]),
      },
      relations: { rooms: true },
    });
  }

  async blockedRoomIds(
    _startDate?: Date,
    _endDate?: Date,
    manager?: EntityManager,
  ) {
    const orders = await this.findActive(manager);
    return [
      ...new Set(orders.flatMap((order) => order.rooms.map((room) => room.id))),
    ];
  }

  async affectedApartmentIds() {
    const orders = await this.findActive();
    return new Set(orders.map((order) => order.apartmentId));
  }
}
