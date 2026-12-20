import { Module } from '@nestjs/common';
import { WorkOrderAvailabilityDataModule } from '../work-orders/work-order-availability-data.module';
import { RoomStateService } from './room-state.service';
@Module({
  imports: [WorkOrderAvailabilityDataModule],
  providers: [RoomStateService],
  exports: [RoomStateService],
})
export class RoomStateDataModule {}
