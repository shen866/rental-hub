import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { LandlordsModule } from '../landlords/landlords.module';
import { MasterLease } from './entities/master-lease.entity';
import { MasterLeasesService } from './services/master-leases.service';
@Module({
  imports: [
    RentalPropertiesModule,
    LandlordsModule,
    TypeOrmModule.forFeature([MasterLease]),
  ],
  providers: [MasterLeasesService],
  exports: [MasterLeasesService],
})
export class MasterLeasesModule {}
