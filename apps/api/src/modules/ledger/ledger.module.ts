import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RentalPropertiesModule } from '../rental-properties/rental-properties.module';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Meter } from '../apartments/entities/meter.entity';
import { Room } from '../apartments/entities/room.entity';
import { Bill } from '../bills/entities/bill.entity';
import { MeterReading } from '../apartments/entities/meter-reading.entity';
import { Expense } from '../expenses/entities/expense.entity';
import { ExpensesModule } from '../expenses/expenses.module';
import { LandlordDeposit } from '../deposit-accounts/entities/landlord-deposit.entity';
import { MasterLease } from '../master-leases/entities/master-lease.entity';
import { Deposit } from '../deposit-accounts/entities/deposit.entity';
import { Lease } from '../leases/entities/lease.entity';
import { LedgerController } from './ledger.controller';
import { LedgerService } from './ledger.service';

/** 经营概览（只读聚合）：应收/应付/毛利/水电差价/空置成本/押金净头寸 */
@Module({
  imports: [
    RentalPropertiesModule,
    ExpensesModule,
    TypeOrmModule.forFeature([
      Apartment,
      Room,
      Meter,
      MeterReading,
      Bill,
      Expense,
      MasterLease,
      Lease,
      Deposit,
      LandlordDeposit,
    ]),
  ],
  controllers: [LedgerController],
  providers: [LedgerService],
  exports: [LedgerService],
})
export class LedgerModule {}
