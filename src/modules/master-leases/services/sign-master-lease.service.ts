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
  ) {}

  async execute(
    organizationId: string,
    dto: SignMasterLeaseDto,
  ): Promise<MasterLease> {
    await this.masterLeasesService.assertSignable(organizationId, dto);

    const masterLeaseId = await this.dataSource.transaction(async (manager) => {
      const masterLease =
        await this.masterLeasesService.createMasterLeaseRecord(
          manager,
          organizationId,
          dto,
        );
      // 草稿只落合同，不产生任何押金/应付联动
      if (masterLease.status !== MasterLeaseStatus.ACTIVE) {
        return masterLease.id;
      }
      await this.apartmentsService.setCurrentMasterLease(
        masterLease.apartmentId,
        masterLease.id,
        manager,
      );
      await this.activateSideEffects(masterLease, manager);
      return masterLease.id;
    });

    return this.masterLeasesService.getById(organizationId, masterLeaseId);
  }

  /** 生效联动：建付房东押金、出首期应付（供签约/激活/续租复用） */
  async activateSideEffects(
    masterLease: MasterLease,
    manager: EntityManager,
  ): Promise<void> {
    if (masterLease.depositAmount > 0) {
      await this.landlordDepositService.create(
        {
          organizationId: masterLease.organizationId,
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
