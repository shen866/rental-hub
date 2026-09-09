import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApartmentsService } from '../../apartments/apartments.service';
import { ExpenseEngineService } from '../../expenses/services/expense-engine.service';
import { MasterLease } from '../entities/master-lease.entity';
import { LandlordDepositService } from './landlord-deposit.service';
import { MasterLeasesService } from './master-leases.service';
import { SignMasterLeaseService } from './sign-master-lease.service';

/**
 * 拿房合同激活编排服务：DRAFT → ACTIVE，写入 Apartment.currentMasterLeaseId，
 * 并联动付房东押金与首期应付（expense.generate 作用域为生效合同，故只有进入 ACTIVE 才出应付）。
 */
@Injectable()
export class ActivateMasterLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly masterLeasesService: MasterLeasesService,
    private readonly apartmentsService: ApartmentsService,
    private readonly landlordDepositService: LandlordDepositService,
    private readonly expenseEngine: ExpenseEngineService,
    private readonly signMasterLeaseService: SignMasterLeaseService,
  ) {}

  /** 激活编排（masterLease.activate）：激活合同并联动公寓经营状态与当前合同指针。 */
  async execute(id: string): Promise<MasterLease> {
    const { masterLease } =
      await this.masterLeasesService.assertActivatable(id);

    await this.dataSource.transaction(async (manager) => {
      const activeLease =
        await this.masterLeasesService.activateMasterLeaseRecord(
          manager,
          masterLease,
        );
      await this.apartmentsService.updateStatusFromMasterLease(
        activeLease,
        manager,
      );
      await this.signMasterLeaseService.activateSideEffects(
        activeLease,
        manager,
      );
    });

    return this.masterLeasesService.getById(id);
  }
}
