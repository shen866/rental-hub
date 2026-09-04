import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsUUID } from 'class-validator';

/** 确认历史数据导入请求 */
export class ImportHistoryConfirmDto {
  @ApiProperty({ description: '预览接口返回的批次 ID' })
  @IsUUID()
  @IsNotEmpty()
  batchId: string;

  @ApiPropertyOptional({
    description: '是否生成历史账单并自动收款，默认 true',
  })
  @IsOptional()
  @IsBoolean()
  generateBills?: boolean;
}
