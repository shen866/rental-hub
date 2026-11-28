import { Module } from '@nestjs/common';
import { BillsModule } from '../bills/bills.module';
import { RemindersController } from './reminders.controller';
import { RemindersService } from './reminders.service';

import { SetupModule } from '../setup/setup.module';

@Module({
  imports: [BillsModule, SetupModule],
  controllers: [RemindersController],
  providers: [RemindersService],
})
export class RemindersModule {}
