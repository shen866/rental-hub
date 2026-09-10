import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { RecordMeterReadingDto } from './record-meter-reading.dto';

/** 批量录入抄表读数请求（逐房间一条，独立事务、部分成功） */
export class RecordMeterReadingsBatchDto {
  /** 最多 100 个房间 */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique((item: RecordMeterReadingDto) => item.roomId)
  @ValidateNested({ each: true })
  @Type(() => RecordMeterReadingDto)
  readings: RecordMeterReadingDto[];
}

/** 批量录入单条结果 */
export class MeterReadingBatchItemResultDto {
  /** 房间 id */
  roomId: string;

  /** 该房间是否录入成功 */
  success: boolean;

  /** 失败原因（成功时为空） */
  error?: string;
}
