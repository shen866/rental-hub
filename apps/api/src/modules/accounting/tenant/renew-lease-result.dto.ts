import { DepositType } from '../../deposit-accounts/entities/deposit.entity';

/** 续租结转的一笔押金（旧合同 DEDUCT 转出 → 新合同 CHARGE 转入） */
export class RenewLeaseCarriedDepositDto {
  /** 押金类型 */
  type: DepositType;

  /** 结转金额（旧押金可用额） */
  amount: number;
}

/** 续租结果（lease.renew） */
export class RenewLeaseResultDto {
  /** 原合同续约返回原 id；换房时返回新合同 id */
  leaseId: string;

  /** 换房时的押金结转明细；原合同续约为空 */
  carried: RenewLeaseCarriedDepositDto[];
}
