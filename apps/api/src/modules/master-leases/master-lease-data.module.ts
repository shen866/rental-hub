import { ManagementHandover } from './entities/management-handover.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MasterLease } from './entities/master-lease.entity';
import { MasterLeaseQueryService } from './services/master-lease-query.service';

@Module({
  imports: [TypeOrmModule.forFeature([MasterLease, ManagementHandover])],
  providers: [MasterLeaseQueryService],
  exports: [MasterLeaseQueryService],
})
export class MasterLeaseDataModule {}
