import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';

/** 录入总表读数的结果 */
export class RecordMasterMeterReadingResultDto {
  /** 水表读数记录 */
  waterReading: MeterReading;

  /** 电表读数记录 */
  powerReading: MeterReading;

  /** 读数归属的拿房合同 */
  masterLease?: MasterLease;
}
