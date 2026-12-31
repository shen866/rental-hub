import { ApiProperty } from '@nestjs/swagger';

export class TaskResultDto {
  @ApiProperty({
    enum: ['success', 'failure', 'difference', 'missing', 'unavailable'],
  })
  result: 'success' | 'failure' | 'difference' | 'missing' | 'unavailable';
  completedAt?: string;
}

export class OperationsDto {
  collectedAt: string;
  version?: string;
  release: TaskResultDto;
  backup: TaskResultDto;
  restore: TaskResultDto;
}
