import { ApiProperty } from '@nestjs/swagger';

export class HealthStatus {
  @ApiProperty({ enum: ['ok', 'error'] })
  status: 'ok' | 'error';
  /** 进程已运行秒数 */
  uptime: number;
  /** 响应生成时间（ISO 8601） */
  timestamp: string;
}
