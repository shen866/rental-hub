import { LeaseCheckoutPlansController } from './controllers/lease-checkout-plans.controller';
import { LeaseCheckoutPlansService } from './services/lease-checkout-plans.service';
import { AuditModule } from '../audit/audit.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lease } from './entities/lease.entity';
import { LeaseLifecycleService } from './services/lease-lifecycle.service';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';

/** 租约生命周期写入模块：首款激活、退租状态流转与到期分流。 */
@Module({
  controllers: [LeaseCheckoutPlansController],
  imports: [
    AuditModule,
    TypeOrmModule.forFeature([Lease]),
    RentalPropertiesModule,
  ],
  providers: [LeaseCheckoutPlansService, LeaseLifecycleService],
  exports: [LeaseCheckoutPlansService, LeaseLifecycleService],
})
export class LeaseLifecycleModule {}
