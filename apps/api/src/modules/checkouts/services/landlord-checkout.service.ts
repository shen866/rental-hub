import { recordInspection, settleInspection } from '../../inspections';
import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Checkout } from '../../inspections/entities/checkout.entity';
import { Settlement, SettlementStatus } from '../entities/settlement.entity';

export type LandlordCheckoutInput = {
  masterLeaseId: string;
  inspectionNote?: string | null;
  damageDeduction?: number;
};

export type LandlordSettlementSnapshotInput = {
  checkoutId: string;
  damageDeduction: number;
  outstanding: { outstanding: number; utilityOutstanding: number };
  depositSettlement: { applied: number; returned: number };
};

/**
 * 房东侧验收单与结算单（checkouts 域）：MasterLease 退房编排只传验收结果，
 * 不再直接保存 Checkout / Settlement 实体。
 */
@Injectable()
export class LandlordCheckoutService {
  /** 创建验收单并录入验收说明与损坏扣款（创建即已验收） */
  createInspectedCheckout(
    input: LandlordCheckoutInput,
    manager: EntityManager,
  ): Promise<Checkout> {
    return recordInspection(manager, {
      masterLeaseId: input.masterLeaseId,
      inspectionNote: input.inspectionNote ?? null,
      damageDeduction: input.damageDeduction ?? 0,
    });
  }

  /** 创建房东侧结算单只读快照并置 SETTLED */
  createSettlementSnapshot(
    input: LandlordSettlementSnapshotInput,
    manager: EntityManager,
  ): Promise<Settlement> {
    return manager.getRepository(Settlement).save(
      manager.getRepository(Settlement).create({
        checkoutId: input.checkoutId,
        unpaidAmount: input.outstanding.outstanding,
        utilityAmount: input.outstanding.utilityOutstanding,
        damageAmount: input.damageDeduction,
        depositAppliedAmount: input.depositSettlement.applied,
        depositReturnedAmount: input.depositSettlement.returned,
        outstandingAmount: input.outstanding.outstanding,
        status: SettlementStatus.SETTLED,
      }),
    );
  }

  /** 验收单仅允许从 INSPECTED 原子推进到 SETTLED。 */
  async settleCheckout(
    checkoutId: string,
    manager: EntityManager,
  ): Promise<void> {
    await settleInspection(manager, checkoutId, '仅待结算验收单可以完成结算');
  }
}
