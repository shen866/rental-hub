import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Checkout } from './entities/checkout.entity';
import { InspectionQueryService } from './inspection-query.service';

@Module({
  imports: [TypeOrmModule.forFeature([Checkout])],
  providers: [InspectionQueryService],
  exports: [InspectionQueryService],
})
export class InspectionDataModule {}
