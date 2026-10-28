import { MeterReading } from '../../bills/entities/meter-reading.entity';

/** 总表读数更正及应付差额追回结果。 */
export class CorrectMasterMeterReadingResultDto {
  /** 更正后的读数记录（含更正审计字段） */
  reading: MeterReading;

  /** 水电金额发生变化的应付 id */
  recalculatedExpenseIds: string[];

  /** 更正后多付、需要登记实际追回的应付 id */
  recoveryRequiredExpenseIds: string[];
}
