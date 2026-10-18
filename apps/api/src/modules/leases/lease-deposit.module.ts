import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Deposit } from './entities/deposit.entity';
import { DepositTransaction } from './entities/deposit-transaction.entity';
import { DepositService } from './services/deposit.service';

/**
 * 租客押金写入模块：押金台账与流水的唯一写入口。
 * 只导出押金服务，Data 模块保持只读查询定位。
 */
@Module({
  imports: [TypeOrmModule.forFeature([Deposit, DepositTransaction])],
  providers: [DepositService],
  exports: [DepositService],
})
export class LeaseDepositModule {}
