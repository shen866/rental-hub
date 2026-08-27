import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApartmentsModule } from '../apartments/apartments.module';
import { BillsModule } from '../bills/bills.module';
import { LeaseDataModule } from '../leases/lease-data.module';
import { SettleDepositService } from '../leases/services/settle-deposit.service';
import { CheckoutsController } from './checkouts.controller';
import { CheckoutService } from './checkout.service';
import { Checkout } from './entities/checkout.entity';
import { Settlement } from './entities/settlement.entity';

/**
 * 退房结算模块（B-7）：验收单查询 + 租客侧退租结算编排（自 leases 抽取复用）+
 * 结算作废/重算（B-8）。
 * SettleDepositService 在此注册供退租结算与 leases 控制器共用（不产生模块循环）。
 */
@Module({
  imports: [BillsModule, LeaseDataModule, ApartmentsModule],
  controllers: [CheckoutsController],
  providers: [CheckoutService, SettleDepositService],
  exports: [CheckoutService, SettleDepositService],
})
export class CheckoutsModule {}
