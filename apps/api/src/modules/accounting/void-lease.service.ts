import { AuditService } from '../audit';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BillsService } from '../bills';
import { LeasesService } from '../leases';

@Injectable()
export class VoidLeaseService {
  constructor(
    private readonly audit: AuditService,
    private readonly dataSource: DataSource,
    private readonly leases: LeasesService,
    private readonly billsService: BillsService,
  ) {}
  /** 管理员只能作废草稿或待首款租约，账单与房间占用在同一事务内回滚。 */
  async void(id: string, operatorId: string, reason?: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const lease = await this.leases.lockForVoid(manager, id);
      await this.billsService.voidInitialContractBills(manager, id);
      await this.leases.finishVoid(manager, lease);
      await this.audit.record(
        {
          action: 'lease.void',
          actorId: operatorId,
          targetType: 'lease',
          targetId: id,
          details: { reason: reason?.trim() ?? null },
        },
        manager,
      );
    });
  }
}
