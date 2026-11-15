import { TerminationReason } from '../termination-reason.enum';

/** 退租发起结果（initiateOnly）：仅终止租约并生成待结算验收单，结算在退房结算页办理 */
export class InitiateTerminationResultDto {
  /** 原始签约期限。 */
  signedEndDate?: Date | null;

  /** 本次解约责任所依据的约定期限。 */
  liabilityEndDate?: Date | null;

  /** 已置为 TERMINATED 的租约 id */
  leaseId: string;

  /** 待结算验收单 id（办理结算入口） */
  checkoutId: string;

  /** 是否提前退租（不等于违约，双方协商免违约金） */
  isEarly: boolean;

  /** 本次退租发起方式 */
  terminationReason: TerminationReason | null;
}
