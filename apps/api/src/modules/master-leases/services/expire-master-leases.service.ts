import { ApartmentsService } from '../../apartments';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, LessThan, Repository } from 'typeorm';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../entities/master-lease.entity';

/**
 * 拿房合同到期流转：结束日已过的 ACTIVE 合同由每日定时任务置 EXPIRED。
 * 到期同步公寓状态为已到期，保留合同指针和现有租客，
 * 不自动续租、不释放房源；后续续租/退房由经办人决定。
 */
@Injectable()
export class ExpireMasterLeasesService {
  constructor(
    @InjectRepository(MasterLease)
    private readonly masterLeasesRepository: Repository<MasterLease>,
    private readonly dataSource: DataSource,
    private readonly outbox: OutboxPublisher,
    private readonly apartments: ApartmentsService,
  ) {}

  /**
   * 到期合同转 EXPIRED（幂等）：只命中 ACTIVE 且结束日早于业务今日的合同，
   * EXPIRED 不再命中；停机跨天后补跑同样只处理一次。
   */
  async expireMasterLeases(
    today: Date = businessDateStart(),
  ): Promise<{ expiredCount: number; masterLeaseIds: string[] }> {
    const candidates = await this.masterLeasesRepository.find({
      where: {
        status: MasterLeaseStatus.ACTIVE,
        isTerminating: false,
        endDate: LessThan(startOfDay(today).toDate()),
      },
      select: { id: true, apartmentId: true },
    });
    if (candidates.length === 0) {
      return { expiredCount: 0, masterLeaseIds: [] };
    }

    const expiredIds: string[] = [];
    await this.dataSource.transaction(async (manager) => {
      for (const candidate of candidates) {
        // 候选读取后可能发生续租/终止；写时重新校验 ACTIVE 和到期条件。
        const updated = await manager.getRepository(MasterLease).update(
          {
            id: candidate.id,
            status: MasterLeaseStatus.ACTIVE,
            isTerminating: false,
            endDate: LessThan(startOfDay(today).toDate()),
          },
          { status: MasterLeaseStatus.EXPIRED },
        );
        if (!updated.affected) continue;
        await this.apartments.expireApartment(
          candidate.apartmentId,
          candidate.id,
          manager,
        );
        expiredIds.push(candidate.id);
        await this.outbox.record(
          {
            eventType: DomainEventType.MasterLeaseExpired,
            aggregateType: AggregateType.MasterLease,
            aggregateId: candidate.id,
            payload: { masterLeaseId: candidate.id },
          },
          manager,
        );
      }
    });

    return {
      expiredCount: expiredIds.length,
      masterLeaseIds: expiredIds,
    };
  }
}
