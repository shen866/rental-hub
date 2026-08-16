import { LandlordDepositTransaction } from '../entities/landlord-deposit-transaction.entity';
import { LandlordDepositStatus } from '../entities/landlord-deposit.entity';

/** 付房东押金详情（含流水） */
export class LandlordDepositDetailDto {
  id: string;

  organizationId: string;

  masterLeaseId: string;

  amount: number;

  /** 已付给房东 */
  paidAmount: number;

  /** 退房时被房东扣减（欠费/损坏） */
  deductedAmount: number;

  /** 退房时从房东处回收 */
  refundedAmount: number;

  /** 押金状态 */
  status: LandlordDepositStatus;

  note?: string | null;

  /** 押金流水（按支付时间升序） */
  transactions: LandlordDepositTransaction[];

  createdAt: Date;

  updatedAt: Date;
}
