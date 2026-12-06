import { LandlordDepositsController } from './controllers/landlord-deposits.controller';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LandlordDepositTransaction } from './entities/landlord-deposit-transaction.entity';
import { LandlordDeposit } from './entities/landlord-deposit.entity';
import { LandlordDepositService } from './services/landlord-deposit.service';

/** 房东押金写入模块：押金台账与流水的唯一写入口。 */
@Module({
  controllers: [LandlordDepositsController],
  imports: [
    TypeOrmModule.forFeature([LandlordDeposit, LandlordDepositTransaction]),
  ],
  providers: [LandlordDepositService],
  exports: [LandlordDepositService],
})
export class MasterLeaseDepositModule {}
