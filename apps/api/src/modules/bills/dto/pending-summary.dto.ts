/** 待收汇总（仪表盘）：可收款整单与今日到期整单的张数及金额 */
export class PendingSummaryDto {
  /** 未结账单笔数 */
  pendingCount: number;

  /** 已确认费用的正待收余额合计 */
  pendingAmount: number;

  /** 今日到期笔数 */
  dueTodayCount: number;

  /** 今日到期合计 */
  dueTodayAmount: number;
}

/** 按租约聚合的待收（租约列表「待收」列与一键收款入口） */
export class LeasePendingSummaryDto {
  /** 租约 id */
  leaseId: string;

  /** 待收合计（仅正余额账单） */
  pending: number;

  /** 可收合计（排除待抄表，仅正余额） */
  collectible: number;

  /** 是否含逾期账单 */
  hasOverdue: boolean;

  /** 最大逾期天数 */
  overdueDays: number;
}
