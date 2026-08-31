import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsUUID } from 'class-validator';

/** 确认历史数据导入请求 */
export class ImportHistoryConfirmDto {
  @ApiProperty({ description: '预览接口返回的批次 ID' })
  @IsUUID()
  @IsNotEmpty()
  batchId: string;
}
