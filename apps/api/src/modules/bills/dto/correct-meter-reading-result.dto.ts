import { MeterReading } from '../../apartments/entities/meter-reading.entity';

/** 更正房间抄表读数的结果 */
export class CorrectMeterReadingResultDto {
  /** 更正后的读数记录（含更正审计字段） */
  reading: MeterReading;

  /** 水电金额因此发生变化的账单 id 列表（已自动重算并回写状态） */
  recalculatedBillIds: string[];
}
