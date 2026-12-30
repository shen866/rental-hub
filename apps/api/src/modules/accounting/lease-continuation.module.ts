import { Module } from '@nestjs/common';
import { LeaseDataModule } from '../leases/lease-data.module';
import { BillsModule } from '../bills/bills.module';

import { LeaseLifecycleModule } from '../leases/lease-lifecycle.module';
import { LeaseContinuationService } from './tenant/lease-continuation.service';

@Module({
  imports: [LeaseDataModule, LeaseLifecycleModule, BillsModule],
  providers: [LeaseContinuationService],
  exports: [LeaseContinuationService],
})
export class LeaseContinuationModule {}

export { LeaseContinuationService };
