import { TerminationReason } from '../termination-reason.enum';

/** 发起退租后的待结算验收单及退租责任信息。 */
export class InitiateTerminationResultDto {
  /** 原始签约期限。 */
  signedEndDate?: Date | null;

  /** 本次解约责任所依据的约定期限。 */
  liabilityEndDate?: Date | null;

  /** 进入退租中的租约 id */
  leaseId: string;

  /** 待结算验收单 id（办理结算入口） */
  checkoutId: string;

  /** 是否提前退租（不等于违约，双方协商免违约金） */
  isEarly: boolean;

  /** 本次退租发起方式 */
  terminationReason: TerminationReason | null;
}
