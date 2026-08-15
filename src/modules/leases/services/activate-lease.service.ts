import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BillingEngineService } from '../../bills/services/billing-engine.service';
import { DepositType } from '../entities/deposit.entity';
import { Lease } from '../entities/lease.entity';
import { LeaseWithExpiredFlag } from './lease-lifecycle.service';
import { LeasesService } from './leases.service';

/**
 * 激活编排服务：DRAFT → ACTIVE，并联动押金账单、初始抄表补齐、占房与首期账单。
 * 步骤顺序与事务边界由本服务负责。
 */
@Injectable()
export class ActivateLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leasesService: LeasesService,
    private readonly billingEngine: BillingEngineService,
  ) {}

  async execute(
    organizationId: string,
    id: string,
  ): Promise<LeaseWithExpiredFlag<Lease>> {
    const { lease } = await this.leasesService.assertActivatable(
      organizationId,
      id,
    );

    await this.dataSource.transaction(async (manager) => {
      const activeLease = await this.leasesService.activateLeaseRecord(
        manager,
        lease,
      );
      await this.billingEngine.createDepositBill(
        activeLease,
        DepositType.ROOM,
        lease.depositAmount,
        manager,
      );
      await this.billingEngine.createDepositBill(
        activeLease,
        DepositType.KEY,
        lease.keyDepositAmount,
        manager,
      );
      // 无任何读数时按 0 补齐初始读数，保证后续账期可算水电
      const readingCount = await this.billingEngine.countLeaseReadings(
        id,
        manager,
      );
      if (readingCount === 0) {
        await this.billingEngine.saveInitialReadings(
          activeLease,
          0,
          0,
          manager,
        );
      }
      await this.leasesService.occupyRoom(manager, lease.roomId);
      await this.billingEngine.generateLeaseBills(
        activeLease,
        { onlyCurrentPeriod: true },
        manager,
      );
    });

    return this.leasesService.getById(organizationId, id);
  }
}
