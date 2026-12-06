import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { AcceptWorkOrderService } from './accept-work-order.service';
import { Module } from '@nestjs/common';
import { ExpensesModule } from '../expenses/expenses.module';
import { WorkOrdersController } from './work-orders/work-orders.controller';

@Module({
  imports: [RentalPropertiesModule, WorkOrdersModule, ExpensesModule],
  controllers: [WorkOrdersController],
  providers: [AcceptWorkOrderService],
})
export class WorkOrderAccountingModule {}
