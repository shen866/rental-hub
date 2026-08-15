import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BillingEngineService } from '../../bills/services/billing-engine.service';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import { DepositType } from '../entities/deposit.entity';
import { Lease, LeaseStatus } from '../entities/lease.entity';
import { LeaseWithExpiredFlag } from './lease-lifecycle.service';
import { LeasesService } from './leases.service';

/**
 * 签约编排服务：校验 → 写租约 → 押金账单 → 初始抄表 → 占房 → 首期账单。
 * 步骤顺序与事务边界由本服务负责，LeasesService / BillingEngineService 只提供各自域内操作。
 */
@Injectable()
export class SignLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leasesService: LeasesService,
    private readonly billingEngine: BillingEngineService,
  ) {}

  async execute(
    organizationId: string,
    dto: CreateLeaseDto,
  ): Promise<LeaseWithExpiredFlag<Lease>> {
    const { room } = await this.leasesService.assertSignable(
      organizationId,
      dto,
    );

    const leaseId = await this.dataSource.transaction(async (manager) => {
      const { lease, fees } = await this.leasesService.createLeaseRecord(
        manager,
        organizationId,
        dto,
      );
      // 草稿只落租约，不产生任何账单联动
      if (lease.status !== LeaseStatus.ACTIVE) {
        return lease.id;
      }

      await this.billingEngine.createDepositBill(
        lease,
        DepositType.ROOM,
        lease.depositAmount,
        manager,
      );
      await this.billingEngine.createDepositBill(
        lease,
        DepositType.KEY,
        lease.keyDepositAmount,
        manager,
      );
      await this.billingEngine.saveInitialReadings(
        lease,
        dto.initialWaterReading,
        dto.initialPowerReading,
        manager,
      );
      await this.leasesService.occupyRoom(manager, room.id);
      await this.billingEngine.generateLeaseBills(
        { ...lease, fees },
        { onlyCurrentPeriod: true },
        manager,
      );
      return lease.id;
    });

    return this.leasesService.getById(organizationId, leaseId);
  }
}
