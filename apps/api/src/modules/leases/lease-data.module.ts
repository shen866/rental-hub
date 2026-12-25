import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lease } from './entities/lease.entity';
import { LeaseQueryService } from './services/lease-query.service';

@Module({
  imports: [TypeOrmModule.forFeature([Lease])],
  providers: [LeaseQueryService],
  exports: [LeaseQueryService],
})
export class LeaseDataModule {}
