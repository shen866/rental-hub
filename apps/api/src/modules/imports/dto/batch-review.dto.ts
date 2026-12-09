import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsIn } from 'class-validator';
import { MigrationBatchDetailDto } from './migration-batch-detail.dto';

export class BatchReviewDto extends MigrationBatchDetailDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } })
  leaseStatusCounts!: Record<string, number>;
}

export class ResolveMissingRoomDto {
  @ApiProperty({ enum: ['addRoom', 'removeLease'] })
  @IsIn(['addRoom', 'removeLease'])
  action!: 'addRoom' | 'removeLease';

  @IsDateString()
  updatedAt!: string;
}
