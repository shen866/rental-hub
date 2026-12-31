import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { ImportModelController } from './controllers/import-model.controller';
import { ImportModelService } from './services/import-model.service';
import {
  AiServiceProfile,
  AiModel,
  AssistantPolicy,
  ImportPolicy,
} from './entities/ai.entity';
@Module({
  imports: [
    AuditModule,
    TypeOrmModule.forFeature([
      AiServiceProfile,
      AiModel,
      AssistantPolicy,
      ImportPolicy,
    ]),
  ],
  controllers: [ImportModelController],
  providers: [ImportModelService],
  exports: [ImportModelService],
})
export class AiModule {}
