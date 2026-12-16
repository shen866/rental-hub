import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { SmsGatewayService } from './sms-gateway.service';
import { SmsSettingsController } from './sms-settings.controller';
@Module({
  imports: [AuditModule],
  controllers: [SmsSettingsController],
  providers: [SmsGatewayService],
  exports: [SmsGatewayService],
})
export class SmsModule {}
