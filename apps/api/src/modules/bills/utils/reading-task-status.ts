/** 应抄任务：应抄月份（当月 1 号 UTC 零点）与其对应的出账日 */
export type RequiredReadingMonth = {
  month: Date;
  billingDate: Date;
};

/** 抄表任务状态（分表租约与拿房合同总表通用） */
export enum MeterReadingTaskStatus {
  /** 签约后尚无任何归属读数（缺初始读数），最优先 */
  MISSING_INITIAL = 'MISSING_INITIAL',
  /** 出账日已过而本月读数仍未抄齐 */
  OVERDUE = 'OVERDUE',
  /** 读数异常：起止读数齐全但本期小于上期（读数倒退），金额算不出，需更正 */
  INVALID = 'INVALID',
  /** 待抄表：本月尚无齐全的读数 */
  PENDING = 'PENDING',
  /** 本月已抄：本月已有齐全的读数 */
  READ = 'READ',
}

/**
 * 解析抄表任务状态：缺初始读数 > 任务逾期 > 待抄表/本月已抄（按本月读数齐全性）。
 * 缺初始读数与逾期由各调用方按域语义判定，此处只负责优先级归并。
 * INVALID（读数异常）不由本函数产生，由账单反查时直接判定。
 */
export const resolveReadingTaskStatus = (input: {
  missingInitial: boolean;
  overdue: boolean;
  ready: boolean;
}): MeterReadingTaskStatus => {
  if (input.missingInitial) return MeterReadingTaskStatus.MISSING_INITIAL;
  if (input.overdue) return MeterReadingTaskStatus.OVERDUE;
  return input.ready
    ? MeterReadingTaskStatus.READ
    : MeterReadingTaskStatus.PENDING;
};

/** 抄表紧急程度排序权重：越紧急越小；同权重按出账日升序 */
export const readingTaskStatusRank = (
  status: MeterReadingTaskStatus,
): number => {
  switch (status) {
    case MeterReadingTaskStatus.MISSING_INITIAL:
      return 0;
    case MeterReadingTaskStatus.OVERDUE:
      return 1;
    case MeterReadingTaskStatus.INVALID:
      return 2;
    case MeterReadingTaskStatus.PENDING:
      return 3;
    case MeterReadingTaskStatus.READ:
      return 4;
  }
};
