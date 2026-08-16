import { DepositType } from '../entities/deposit.entity';

/** 续租结转的一笔押金（旧合同 DEDUCT 转出 → 新合同 CHARGE 转入） */
export class RenewLeaseCarriedDepositDto {
  /** 押金类型 */
  type: DepositType;

  /** 结转金额（旧押金可用额） */
  amount: number;
}

/** 续租结果（lease.renew） */
export class RenewLeaseResultDto {
  /** 新生效的衔接租约 id */
  leaseId: string;

  /** 逐笔押金结转明细 */
  carried: RenewLeaseCarriedDepositDto[];
}
