import { ApiProperty } from '@nestjs/swagger';

export class TaskResultDto {
  @ApiProperty({
    enum: ['success', 'failure', 'difference', 'missing', 'unavailable'],
  })
  result: 'success' | 'failure' | 'difference' | 'missing' | 'unavailable';
  completedAt?: string;
}

export class BillingFailureDto {
  id: string;
  apartmentName: string;
  side: string;
  throughDate: string;
  createdAt: Date;
  diagnosis: string;
}

export class OperationsDto {
  collectedAt: string;
  version?: string;
  release: TaskResultDto;
  backup: TaskResultDto;
  restore: TaskResultDto;
}
