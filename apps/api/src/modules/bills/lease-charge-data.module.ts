import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LeaseCharge } from './entities/lease-charge.entity';
import { LeaseChargeQueryService } from './services/lease-charge-query.service';

@Module({
  imports: [TypeOrmModule.forFeature([LeaseCharge])],
  providers: [LeaseChargeQueryService],
  exports: [LeaseChargeQueryService],
})
export class LeaseChargeDataModule {}
