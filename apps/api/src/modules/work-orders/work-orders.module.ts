import { PropertyDataModule } from '../apartments/property-data.module';
import { MemberDataModule } from '../identity/member-data.module';
import { Module } from '@nestjs/common';
import { SetupModule } from '../setup/setup.module';
import { WorkOrdersService } from './work-orders.service';

@Module({
  imports: [SetupModule, MemberDataModule, PropertyDataModule],
  exports: [WorkOrdersService],
  providers: [WorkOrdersService],
})
export class WorkOrdersModule {}
