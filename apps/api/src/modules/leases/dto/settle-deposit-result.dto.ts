import { DepositTransaction } from '../entities/deposit-transaction.entity';
import { Deposit } from '../entities/deposit.entity';

/** 押金清算结果（deposit.settle） */
export class SettleDepositResultDto {
  /** 清算后的押金记录 */
  deposits: Deposit[];

  /** 抵扣流水（DEDUCT） */
  deductTransactions: DepositTransaction[];

  /** 退款流水（REFUND） */
  refundTransactions: DepositTransaction[];

  /** 清算前未结账单余额合计（含尾期账单） */
  unpaidBeforeAmount: number;

  /** 押金抵扣额 = ΣDEDUCT 流水 */
  deductedAmount: number;

  /** 押金退回额 = ΣREFUND 流水 */
  refundedAmount: number;

  /** 尾账差额：押金不足时租客倒欠（Σ尾账未收） */
  outstandingAmount: number;

  /** 改标 SETTLEMENT 的尾账账单 id */
  settlementBillIds: string[];
}
