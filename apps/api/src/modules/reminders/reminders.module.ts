import { Module } from '@nestjs/common';
import { BillsModule } from '../bills/bills.module';
import { RemindersController } from './reminders.controller';
import { RemindersService } from './reminders.service';

@Module({
  imports: [BillsModule],
  controllers: [RemindersController],
  providers: [RemindersService],
})
export class RemindersModule {}
