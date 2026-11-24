import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { ExpireMasterLeasesService } from './services/expire-master-leases.service';
import { MasterLease } from './entities/master-lease.entity';
import { MasterLeaseLifecycleService } from './services/master-lease-lifecycle.service';

/** 拿房合同生命周期写入模块：到期、终止与作废恢复。 */
@Module({
  imports: [TypeOrmModule.forFeature([MasterLease]), ApartmentsModule],
  providers: [MasterLeaseLifecycleService, ExpireMasterLeasesService],
  exports: [MasterLeaseLifecycleService, ExpireMasterLeasesService],
})
export class MasterLeaseLifecycleModule {}
