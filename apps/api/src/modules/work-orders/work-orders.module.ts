import { Module } from '@nestjs/common';
import { SetupModule } from '../setup/setup.module';
import { WorkOrdersService } from './work-orders.service';

@Module({
  imports: [SetupModule],
  exports: [WorkOrdersService],
  providers: [WorkOrdersService],
})
export class WorkOrdersModule {}
