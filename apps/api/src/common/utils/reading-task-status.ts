/** 抄表任务状态（分表租约与拿房合同总表通用） */
export enum MeterReadingTaskStatus {
  /** 签约后尚无任何归属读数（缺初始读数），最优先 */
  MISSING_INITIAL = 'MISSING_INITIAL',
  /** 出账日已过而本月读数仍未抄齐 */
  OVERDUE = 'OVERDUE',
  /** 待抄表：本月尚无齐全的读数 */
  PENDING = 'PENDING',
  /** 本月已抄：本月已有齐全的读数 */
  READ = 'READ',
}

/**
 * 解析抄表任务状态：缺初始读数 > 任务逾期 > 待抄表/本月已抄（按本月读数齐全性）。
 * 缺初始读数与逾期由各调用方按域语义判定，此处只负责优先级归并。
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
    case MeterReadingTaskStatus.PENDING:
      return 2;
    case MeterReadingTaskStatus.READ:
      return 3;
  }
};
