import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';

/** 基础设施健康检查：存活探针与就绪探针（挂载在 /api/health） */
@Module({
  controllers: [HealthController],
})
export class HealthModule {}
