import { SettleDepositResultDto } from './settle-deposit-result.dto';

/** 退租结果（lease.terminate）：押金清算结果 + 编排产物 id */
export class TerminateLeaseResultDto extends SettleDepositResultDto {
  /** 已置为 TERMINATED 的租约 id */
  leaseId: string;

  /** 验收单 id（SETTLED） */
  checkoutId: string;

  /** 清算单 id（SETTLED 只读快照） */
  settlementId: string;

  /** 尾期账单 id */
  tailBillId: string;

  /** 是否提前退租（terminateDate 早于租约 endDate；供前端「押金不退」提示用） */
  isEarly: boolean;

  /** 本次结算采用的未完成账单处理方式（INDIVIDUAL / UNIFIED） */
  unfinishedBillHandling: string;
}
