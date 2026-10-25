import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditService } from './audit.service';
import { OperationAudit } from './entities/operation-audit.entity';

@Module({
  imports: [TypeOrmModule.forFeature([OperationAudit])],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
