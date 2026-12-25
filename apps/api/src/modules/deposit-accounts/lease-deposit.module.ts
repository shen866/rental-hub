import { DepositsController } from './controllers/deposits.controller';
import { KeyDepositsService } from './services/key-deposits.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Deposit } from './entities/deposit.entity';
import { DepositTransaction } from './entities/deposit-transaction.entity';
import { DepositService } from './services/deposit.service';

/**
 * 租客押金写入模块：押金台账与流水的唯一写入口。
 */
@Module({
  controllers: [DepositsController],
  imports: [TypeOrmModule.forFeature([Deposit, DepositTransaction])],
  providers: [DepositService, KeyDepositsService],
  exports: [DepositService, KeyDepositsService],
})
export class LeaseDepositModule {}
