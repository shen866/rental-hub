import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Room } from '../apartments/entities/room.entity';
import { Deposit } from '../leases/entities/deposit.entity';
import { Lease } from '../leases/entities/lease.entity';
import { BillingEngineService } from './billing-engine.service';
import { BillsController } from './bills.controller';
import { BillsService } from './bills.service';
import { BillItem } from './entities/bill-item.entity';
import { Bill } from './entities/bill.entity';
import { MeterReading } from './entities/meter-reading.entity';
import { Payment } from './entities/payment.entity';
import { LeasePaymentsController } from './lease-payments.controller';
import { MeterReadingsController } from './meter-readings.controller';
import { MeterReadingsService } from './meter-readings.service';
import { PaymentsService } from './payments.service';

/**
 * 账单模块：账单生成引擎、收款、抄表。
 * 单向依赖约定：leases → bills（leases 模块注入 BillingEngineService / PaymentsService）
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Bill,
      BillItem,
      Payment,
      MeterReading,
      Lease,
      Deposit,
      Room,
    ]),
  ],
  controllers: [
    BillsController,
    MeterReadingsController,
    LeasePaymentsController,
  ],
  providers: [
    BillingEngineService,
    PaymentsService,
    BillsService,
    MeterReadingsService,
  ],
  exports: [BillingEngineService, PaymentsService],
})
export class BillsModule {}
