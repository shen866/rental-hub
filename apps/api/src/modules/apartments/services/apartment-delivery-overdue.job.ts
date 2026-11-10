import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource, In, LessThanOrEqual } from 'typeorm';
import {
  BUSINESS_TIME_ZONE,
  businessDateStart,
} from '../../../common/utils/date.util';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { Apartment, ApartmentStatus } from '../entities/apartment.entity';

/**
 * 公寓交付逾期检测任务：每日扫描待交付公寓，若约定交付日已到则自动标记为逾期，
 * 并写入 Outbox 域事件供下游通知。
 */
@Injectable()
export class ApartmentDeliveryOverdueJob {
  private readonly logger = new Logger(ApartmentDeliveryOverdueJob.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 每日 UTC 00:10 检测交付逾期（晚于出账触发 5 分钟，避免并发） */
  @Cron('10 0 * * *', { timeZone: BUSINESS_TIME_ZONE })
  async checkOverdue(): Promise<void> {
    const overdueApartments =
      await this.findOverdueApartments(businessDateStart());
    for (const apartment of overdueApartments) {
      await this.markOverdue(apartment);
    }
  }

  /** 待交付公寓中，约定交付日已到（≤ today）的公寓 */
  private async findOverdueApartments(today: Date): Promise<Apartment[]> {
    const pending = await this.dataSource.getRepository(Apartment).find({
      where: { status: ApartmentStatus.PENDING_DELIVERY },
    });
    const leaseIds = pending
      .map((apartment) => apartment.currentMasterLeaseId)
      .filter(Boolean) as string[];
    if (leaseIds.length === 0) return [];

    const overdueLeases = await this.dataSource
      .getRepository(MasterLease)
      .find({
        where: {
          id: In(leaseIds),
          deliveryDate: LessThanOrEqual(today),
        },
      });
    const overdueApartmentIds = new Set(
      overdueLeases.map((lease) => lease.apartmentId),
    );
    return pending.filter((apartment) => overdueApartmentIds.has(apartment.id));
  }

  /** 单个公寓标记逾期：置 DELIVERY_OVERDUE + 写 Outbox 域事件（同事务） */
  private async markOverdue(apartment: Apartment): Promise<void> {
    try {
      let marked = false;
      await this.dataSource.transaction(async (manager) => {
        const updated = await manager.getRepository(Apartment).update(
          {
            id: apartment.id,
            status: ApartmentStatus.PENDING_DELIVERY,
          },
          { status: ApartmentStatus.DELIVERY_OVERDUE },
        );
        if (!updated.affected) return;
        marked = true;
        await this.outbox.record(
          {
            eventType: DomainEventType.ApartmentDeliveryOverdue,
            aggregateType: AggregateType.Apartment,
            aggregateId: apartment.id,
            payload: {
              apartmentId: apartment.id,
              masterLeaseId: apartment.currentMasterLeaseId as string,
            },
          },
          manager,
        );
      });
      if (marked) this.logger.log(`公寓 ${apartment.id} 已标记为交付逾期`);
    } catch (error) {
      this.logger.error(
        `标记公寓 ${apartment.id} 交付逾期失败`,
        error as Error,
      );
    }
  }
}
