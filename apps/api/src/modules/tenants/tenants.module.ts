import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LeaseDataModule } from '../leases/lease-data.module';
import { Tenant } from './entities/tenant.entity';
import { TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';

@Module({
  imports: [
    RentalPropertiesModule,
    TypeOrmModule.forFeature([Tenant]),
    LeaseDataModule,
  ],
  controllers: [TenantsController],
  providers: [TenantsService],
  exports: [TenantsService],
})
export class TenantsModule {}
