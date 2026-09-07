import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsUUID } from 'class-validator';
export class ImportHistoryConfirmDto {
  @ApiProperty({ description: '已校验预览批次 ID' })
  @IsUUID()
  @IsNotEmpty()
  batchId: string;
}
