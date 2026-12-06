import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BillsModule } from '../bills/bills.module';
import { Lease } from '../leases/entities/lease.entity';
import { LeaseLifecycleModule } from '../leases/lease-lifecycle.module';
import { LeaseContinuationService } from './tenant/lease-continuation.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Lease]),
    LeaseLifecycleModule,
    BillsModule,
  ],
  providers: [LeaseContinuationService],
  exports: [LeaseContinuationService],
})
export class LeaseContinuationModule {}

export { LeaseContinuationService };
