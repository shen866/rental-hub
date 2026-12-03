import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { UtilityReadingDto } from './utility-reading.dto';

/** 批量补录单条：目标费用 + 该期上下期水电读数 */
export class UtilityReadingBatchItemDto extends UtilityReadingDto {
  /** 待补录的费用 id */
  @IsUUID()
  billId: string;
}

/** 批量补录水电读数请求（按房间补录向导一次提交全部期次） */
export class ApplyUtilityReadingsBatchDto {
  /** 同一租约的待抄水电费用，按账期从旧到新，最多 100 期 */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique((item: UtilityReadingBatchItemDto) => item.billId)
  @ValidateNested({ each: true })
  @Type(() => UtilityReadingBatchItemDto)
  items: UtilityReadingBatchItemDto[];
}

/** 批量补录单条结果 */
export class UtilityReadingBatchItemResultDto {
  /** 费用 id */
  billId: string;

  /** 该费用是否补录成功 */
  success: boolean;

  /** 失败原因（成功时为空） */
  error?: string;
}
