import { Module } from '@nestjs/common';
import { ExpensesModule } from '../expenses/expenses.module';
import { SetupModule } from '../setup/setup.module';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrdersService } from './work-orders.service';

@Module({
  imports: [ExpensesModule, SetupModule],
  controllers: [WorkOrdersController],
  providers: [WorkOrdersService],
})
export class WorkOrdersModule {}
