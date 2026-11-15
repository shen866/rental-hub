import { MeterReading } from '../../bills/entities/meter-reading.entity';

/** 总表读数更正结果。 */
export class CorrectMasterMeterReadingResultDto {
  /** 更正后的读数记录（含更正审计字段） */
  reading: MeterReading;
}
