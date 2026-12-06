import { LeaseLifecycleModule } from '../leases/lease-lifecycle.module';
import { ApartmentManagementService } from './services/apartment-management.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { ExpireMasterLeasesService } from './services/expire-master-leases.service';
import { MasterLease } from './entities/master-lease.entity';
import { MasterLeaseLifecycleService } from './services/master-lease-lifecycle.service';

/** 拿房合同生命周期写入模块：到期、终止与作废恢复。 */
@Module({
  imports: [
    TypeOrmModule.forFeature([MasterLease]),
    RentalPropertiesModule,
    LeaseLifecycleModule,
  ],
  providers: [
    ApartmentManagementService,
    MasterLeaseLifecycleService,
    ExpireMasterLeasesService,
  ],
  exports: [
    ApartmentManagementService,
    MasterLeaseLifecycleService,
    ExpireMasterLeasesService,
  ],
})
export class MasterLeaseLifecycleModule {}
