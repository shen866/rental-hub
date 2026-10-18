import { Module } from '@nestjs/common';
import { LeaseBillingCursorService } from './services/lease-billing-cursor.service';

/** 租约出账游标写入模块：供 bills 出账/作废回滚游标。 */
@Module({
  providers: [LeaseBillingCursorService],
  exports: [LeaseBillingCursorService],
})
export class LeaseBillingCursorModule {}
