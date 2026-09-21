import { MeterReadingTaskStatus } from '../../../common/utils/reading-task-status';

/** 总表抄表任务（生效拿房合同 + 最新总表读数，按抄表紧急程度排序） */
export class MasterLeaseReadingTaskDto {
  /** 拿房合同 id */
  masterLeaseId: string;

  /** 公寓 id */
  apartmentId: string;

  /** 公寓名称 */
  apartmentName: string;

  /** 房东名称 */
  landlordName: string;

  /** 合同起始日（缺初始读数任务缺失的月份即起始月） */
  startDate: Date;

  /** 本合同最近一次水表读数月份（YYYY-MM，无读数时为 null） */
  lastWaterMonth: string | null;

  /** 本合同最近一次水表录入时间（无读数时为 null） */
  lastWaterRecordedAt: Date | null;

  /** 本合同最近一次水表读数（无读数时为 null） */
  lastWaterValue: number | null;

  /** 本合同最近一次电表读数月份（YYYY-MM，无读数时为 null） */
  lastPowerMonth: string | null;

  /** 本合同最近一次电表录入时间（无读数时为 null） */
  lastPowerRecordedAt: Date | null;

  /** 本合同最近一次电表读数（无读数时为 null） */
  lastPowerValue: number | null;

  /** 下次出账日（出账游标；尚未收养时为 null） */
  nextBillingDate: Date | null;

  /** 抄表任务状态：缺初始读数 > 任务逾期 > 待抄表 > 本月已抄 */
  readingStatus: MeterReadingTaskStatus;
}
