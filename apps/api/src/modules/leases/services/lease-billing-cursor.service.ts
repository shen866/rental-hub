import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Lease } from '../entities/lease.entity';

/**
 * 租约出账游标写入：bills 生成/作废账单时推进或回滚 nextBillingDate。
 * 游标属于租约数据，由 leases 域公开本服务供出账使用。
 */
@Injectable()
export class LeaseBillingCursorService {
  /** 出账完成后推进游标到下一出账日 */
  async advance(
    manager: EntityManager,
    leaseId: string,
    nextBillingDate: Date,
  ): Promise<void> {
    await manager.getRepository(Lease).update(leaseId, { nextBillingDate });
  }

  /** 账单作废：仅当游标为空或晚于该出账日时回滚，避免覆盖已推进的游标 */
  async resetIfAfter(
    manager: EntityManager,
    leaseId: string,
    billingDate: Date,
  ): Promise<void> {
    await manager
      .getRepository(Lease)
      .createQueryBuilder()
      .update()
      .set({ nextBillingDate: billingDate })
      .where('id = :leaseId')
      .andWhere(
        '("nextBillingDate" IS NULL OR "nextBillingDate" > :billingDate)',
      )
      .setParameters({ leaseId, billingDate })
      .execute();
  }
}
