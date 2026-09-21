import { MeterReadingTaskStatus } from '../../../common/utils/reading-task-status';

/** 可抄表房间（ACTIVE 租约房间 + 各房间最新水电读数，按抄表紧急程度排序） */
export class MeterReadingRoomDto {
  /** 租约 id */
  leaseId: string;

  /** 租客 id */
  tenantId: string;

  /** 房间 id */
  roomId: string;

  /** 房间号 */
  roomNo: string;

  /** 公寓 id */
  apartmentId: string;

  /** 公寓名称 */
  apartmentName: string;

  /** 租约起始日（缺初始读数任务缺失的月份即起始月） */
  startDate: Date;

  /** 本租约最近一次水表读数月份（YYYY-MM，无读数时为 null） */
  lastWaterMonth: string | null;

  /** 本租约最近一次水表录入时间（无读数时为 null） */
  lastWaterRecordedAt: Date | null;

  /** 本租约最近一次水表读数（无读数时为 null） */
  lastWaterValue: number | null;

  /** 本租约最近一次电表读数月份（YYYY-MM，无读数时为 null） */
  lastPowerMonth: string | null;

  /** 本租约最近一次电表录入时间（无读数时为 null） */
  lastPowerRecordedAt: Date | null;

  /** 本租约最近一次电表读数（无读数时为 null） */
  lastPowerValue: number | null;

  /** 下次出账日：出账游标指向的待出账日（已出账的周期日不再返回；游标为空回落序列首日） */
  nextBillingDate: Date | null;

  /** 本月按表计费的读数是否已抄齐（含租计费的表自动满足，与下次出账日无关） */
  readingsReady: boolean;

  /** 抄表任务状态：缺初始读数 > 任务逾期 > 待抄表 > 本月已抄 */
  readingStatus: MeterReadingTaskStatus;
}
