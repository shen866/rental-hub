import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, In, Not } from 'typeorm';
import { BillsService } from '../bills';
import { Bill, BillSource, BillStatus } from '../bills/entities/bill.entity';
import { LeasesService } from '../leases';

@Injectable()
export class VoidLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leases: LeasesService,
    private readonly billsService: BillsService,
  ) {}
  /** 管理员只能作废草稿或待首款租约，账单与房间占用在同一事务内回滚。 */
  async void(id: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const lease = await this.leases.lockForVoid(manager, id);
      const repository = manager.getRepository(Bill);
      const contractBills = {
        leaseId: id,
        source: In([BillSource.INITIAL, BillSource.PERIODIC]),
      };
      if (await repository.existsBy({ ...contractBills, paidAmount: Not(0) }))
        throw new BadRequestException('已发生首款核销，请先冲正后再作废');
      const bills = await repository.findBy({
        ...contractBills,
        status: In([BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PENDING]),
      });
      for (const bill of bills)
        await this.billsService.void(
          bill.id,
          null,
          '管理员作废待首款租约',
          manager,
        );
      await this.leases.finishVoid(manager, lease);
    });
  }
}
