import { Room } from '../../apartments/entities/room.entity';
import { Lease } from '../../leases/entities/lease.entity';
import { MeterReading } from '../../apartments/entities/meter-reading.entity';

/** 录入房间抄表读数的结果 */
export class RecordMeterReadingResultDto {
  /** 水表读数记录 */
  waterReading?: MeterReading;

  /** 电表读数记录 */
  powerReading?: MeterReading;

  /** 读数归属的租约（读数日期内无生效租约时为 null） */
  lease: Lease | null;

  /** 抄表房间（含公寓） */
  room: Room;

  /** 触发重试的待出账账单数（水电金额为 0 的未结清账单） */
  pendingBillCount: number;

  /** 重试后完成出账的账单 id 列表 */
  completedBillIds: string[];
}
