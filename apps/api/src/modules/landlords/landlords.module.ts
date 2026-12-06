import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Landlord } from './entities/landlord.entity';
import { LandlordsController } from './landlords.controller';
import { LandlordsService } from './landlords.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [
    RentalPropertiesModule,
    TypeOrmModule.forFeature([Landlord]),
    AuditModule,
  ],
  controllers: [LandlordsController],
  providers: [LandlordsService],
  exports: [LandlordsService],
})
export class LandlordsModule {}
