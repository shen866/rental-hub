import { RenovationsController } from './renovations.controller';
import { RenovationsService } from './services/renovations.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { BillsModule } from '../bills/bills.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { Room } from '../apartments/entities/room.entity';
import { WorkOrder } from './entities/work-order.entity';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrdersService } from './work-orders.service';

@Module({
  imports: [
    ApartmentsModule,
    BillsModule,
    ExpensesModule,
    TypeOrmModule.forFeature([WorkOrder, Room]),
  ],
  controllers: [WorkOrdersController, RenovationsController],
  providers: [WorkOrdersService, RenovationsService],
})
export class WorkOrdersModule {}
