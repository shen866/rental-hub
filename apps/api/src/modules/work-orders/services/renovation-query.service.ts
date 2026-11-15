import { Injectable } from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  LessThanOrEqual,
  MoreThanOrEqual,
} from 'typeorm';
import { businessDateStart } from '../../../common/utils/date.util';
import { Renovation, RenovationStatus } from '../entities/renovation.entity';

/** 跨域只读装修可用性查询；未开工、完工、取消的工程不限制出租。 */
@Injectable()
export class RenovationQueryService {
  constructor(private readonly dataSource: DataSource) {}

  /** 查询已开工且施工日期与目标租期有交集的工程，日期包含首尾日。 */
  findOverlapping(
    startDate = businessDateStart(),
    endDate = startDate,
    manager?: EntityManager,
  ) {
    return (manager ?? this.dataSource).getRepository(Renovation).find({
      where: {
        status: RenovationStatus.IN_PROGRESS,
        startDate: LessThanOrEqual(endDate),
        endDate: MoreThanOrEqual(startDate),
      },
    });
  }

  async blockedRoomIds(
    startDate?: Date,
    endDate?: Date,
    manager?: EntityManager,
  ) {
    const orders = await this.findOverlapping(startDate, endDate, manager);
    return [...new Set(orders.flatMap((order) => order.roomIds))];
  }

  async renovatingApartmentIds() {
    const orders = await this.findOverlapping();
    return new Set(orders.map((order) => order.apartmentId));
  }
}
