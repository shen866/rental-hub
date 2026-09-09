import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ApartmentsService } from '../../apartments/apartments.service';
import { ExpenseEngineService } from '../../expenses/services/expense-engine.service';
import { SignMasterLeaseDto } from '../dto/sign-master-lease.dto';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../entities/master-lease.entity';
import { LandlordDepositService } from './landlord-deposit.service';
import { MasterLeasesService } from './master-leases.service';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

/**
 * 拿房签约编排服务：校验公寓排他 → 写合同（DRAFT 或直接生效）→
 * 生效时联动：写入 Apartment.currentMasterLeaseId → 付房东押金 → 首期应付。
 */
@Injectable()
export class SignMasterLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly masterLeasesService: MasterLeasesService,
    private readonly apartmentsService: ApartmentsService,
    private readonly landlordDepositService: LandlordDepositService,
    private readonly expenseEngine: ExpenseEngineService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 签约编排（masterLease.sign），同一事务内：合同落库 → 排他激活 → 房东押金创建。 */
  async execute(dto: SignMasterLeaseDto): Promise<MasterLease> {
    await this.masterLeasesService.assertSignable(dto);

    const masterLeaseId = await this.dataSource.transaction(async (manager) => {
      const masterLease =
        await this.masterLeasesService.createMasterLeaseRecord(manager, dto);
      // 草稿只落合同，不产生任何押金/应付联动
      if (masterLease.status !== MasterLeaseStatus.ACTIVE) {
        return masterLease.id;
      }
      await this.apartmentsService.setCurrentMasterLease(
        masterLease.apartmentId,
        masterLease.id,
        manager,
      );
      await this.apartmentsService.updateStatusFromMasterLease(
        masterLease,
        manager,
      );
      await this.activateSideEffects(masterLease, manager);
      await this.outbox.record(
        {
          eventType: DomainEventType.MasterLeaseSigned,
          aggregateType: AggregateType.MasterLease,
          aggregateId: masterLease.id,
          payload: { masterLeaseId: masterLease.id },
        },
        manager,
      );
      return masterLease.id;
    });

    return this.masterLeasesService.getById(masterLeaseId);
  }

  /** 生效联动：建付房东押金、出首期应付（供签约/激活/续租复用） */
  async activateSideEffects(
    masterLease: MasterLease,
    manager: EntityManager,
  ): Promise<void> {
    if (masterLease.depositAmount > 0) {
      await this.landlordDepositService.create(
        {
          masterLeaseId: masterLease.id,
          amount: masterLease.depositAmount,
        },
        manager,
      );
    }
    await this.expenseEngine.generateMasterLeaseExpenses(
      masterLease,
      { onlyCurrentPeriod: true },
      manager,
    );
  }
}
