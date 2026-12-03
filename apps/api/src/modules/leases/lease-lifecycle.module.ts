import { LeaseCharge } from './entities/lease-charge.entity';
import { LeaseChargeAgreementsService } from './services/lease-charge-agreements.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lease } from './entities/lease.entity';
import { LeaseLifecycleService } from './services/lease-lifecycle.service';
import { ApartmentsModule } from '../apartments/apartments.module';

/** 租约生命周期写入模块：首款激活、退租状态流转与到期分流。 */
@Module({
  imports: [TypeOrmModule.forFeature([Lease, LeaseCharge]), ApartmentsModule],
  providers: [LeaseLifecycleService, LeaseChargeAgreementsService],
  exports: [LeaseLifecycleService, LeaseChargeAgreementsService],
})
export class LeaseLifecycleModule {}
