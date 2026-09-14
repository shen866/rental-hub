import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ImportHandoverDto } from './import-handover.dto';

export class ImportBulkDto {
  @ApiProperty({ type: [String], description: '明确选择的租约，最多 100 份' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  leaseIds: string[];

  @ApiPropertyOptional({
    type: ImportHandoverDto,
    description: '批量补充的信息；只填尚未确认的项目',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ImportHandoverDto)
  values?: ImportHandoverDto;
}

export class ImportBulkItemDto {
  @ApiPropertyOptional() runId?: string;
  @ApiProperty() leaseId: string;
  @ApiProperty() success: boolean;
  @ApiPropertyOptional() error?: string;
}

export class ImportTaskQueryDto {
  @ApiPropertyOptional({ description: '只查看此任务涉及的租约' })
  @IsOptional()
  @IsUUID()
  batchId?: string;
}
