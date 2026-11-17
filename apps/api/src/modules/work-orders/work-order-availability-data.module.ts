import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkOrder } from './entities/work-order.entity';
import { WorkOrderAvailabilityService } from './services/work-order-availability.service';

@Module({
  imports: [TypeOrmModule.forFeature([WorkOrder])],
  providers: [WorkOrderAvailabilityService],
  exports: [WorkOrderAvailabilityService],
})
export class WorkOrderAvailabilityDataModule {}
