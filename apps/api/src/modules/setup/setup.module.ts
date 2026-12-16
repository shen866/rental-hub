import { SmsModule } from '../sms/sms.module';
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SystemState } from './entities/system-state.entity';
import { SetupController } from './setup.controller';
import { SetupService } from './setup.service';

import { SystemSettingsService } from './system-settings.service';

@Module({
  imports: [SmsModule, AuditModule, TypeOrmModule.forFeature([SystemState])],
  controllers: [SetupController],
  providers: [SetupService, SystemSettingsService],
  exports: [SetupService, SystemSettingsService],
})
export class SetupModule {}
