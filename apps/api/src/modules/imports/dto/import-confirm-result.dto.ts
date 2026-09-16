import { ApiProperty } from '@nestjs/swagger';
import { ImportRowOutcome } from '../types/history-row.type';

/** 提交迁入结果：逐行落地情况与系统生成的租约编号 */
export class ImportConfirmResultDto {
  @ApiProperty()
  batchId: string;

  @ApiProperty()
  created: number;

  @ApiProperty()
  updated: number;

  @ApiProperty()
  unchanged: number;

  @ApiProperty({ type: [Object] })
  outcomes: ImportRowOutcome[];
}
