import { LandlordDepositTransaction } from '../entities/landlord-deposit-transaction.entity';
import { LandlordDeposit } from '../entities/landlord-deposit.entity';

/** 房东押金清算结果（landlordDeposit.settle） */
export class SettleLandlordDepositResultDto {
  /** 清算后的押金记录 */
  deposit: LandlordDeposit;

  /** 被扣流水（DEDUCT，未扣减时为 null） */
  deductTransaction: LandlordDepositTransaction | null;

  /** 回收流水（RECOVER，未回收时为 null） */
  recoverTransaction: LandlordDepositTransaction | null;
}
