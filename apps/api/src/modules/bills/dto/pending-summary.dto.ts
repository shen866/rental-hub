/** 待收汇总（仪表盘）：全部未结账单（UNPAID + PENDING）与今日到期的笔数/金额 */
export class PendingSummaryDto {
  /** 未结账单笔数 */
  pendingCount: number;

  /** 未结合计应收（含净退付负值的轧差口径） */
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
