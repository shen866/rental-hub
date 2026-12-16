import { IdentityModule } from '../identity/identity.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { Module } from '@nestjs/common';
import { BillsModule } from '../bills/bills.module';
import { RemindersController } from './reminders.controller';
import { RemindersService } from './reminders.service';

import { SetupModule } from '../setup/setup.module';

@Module({
  imports: [BillsModule, SetupModule, IdentityModule],
  controllers: [RemindersController, DashboardController],
  providers: [RemindersService, DashboardService],
})
export class RemindersModule {}
