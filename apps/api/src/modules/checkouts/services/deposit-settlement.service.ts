import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  addMoney,
  depositAvailable,
  subMoney,
} from '../../../common/utils/money.util';
import { SettlementBillService, type DepositBillSnapshot } from '../../bills';
import {
  BillCategory,
  ReceivableDraft,
} from '../../bills/entities/receivable.types';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import {
  DepositStatus,
  DepositType,
} from '../../deposit-accounts/entities/deposit.entity';
import { Lease } from '../../leases/entities/lease.entity';
import { DepositService } from '../../deposit-accounts';
import type { DepositSettlementResult } from './checkout-settlement.types';

/**
 * 退租结算中的押金处理：把剩余可退押金记为 REFUND 并产出结算账单负项，
 * 同时收敛不再收取的押金应收。押金写入统一经 DepositService，
 * 押金账单调整统一经 bills 的 SettlementBillService。
 */
@Injectable()
export class DepositSettlementService {
  constructor(
    private readonly depositService: DepositService,
    private readonly settlementBills: SettlementBillService,
  ) {}

  async roomBalance(leaseId: string, manager: EntityManager) {
    const deposits = await this.depositService.findByLeaseId(leaseId, manager);
    return addMoney(
      ...deposits
        .filter((d) => d.type === DepositType.ROOM)
        .map(depositAvailable),
    );
  }

  /**
   * 押金退出：每笔可退余额记 REFUND 并产出结算账单负项。
   * 抵扣不发生在这里——定损/违约金/水电等全部在结算账单轧差中扣减；
   * 未结清的押金账单作废（退租后不再收取押金）。
   */
  async settleDeposits(
    lease: Lease,
    refundMethod: PaymentMethod | undefined,
    checkoutId: string,
    operatorId: string,
    terminateDate: Date,
    manager: EntityManager,
    transferRoomDeposit?: number,
  ): Promise<DepositSettlementResult> {
    // 押金实收以账单收款为准同步 CHARGE 流水（流水是唯一事实源）
    const initialDeposits = await this.depositService.findByLeaseId(
      lease.id,
      manager,
    );
    for (const deposit of initialDeposits) {
      if (
        [
          DepositStatus.UNPAID,
          DepositStatus.PARTIAL,
          DepositStatus.PAID,
        ].includes(deposit.status)
      ) {
        // 押金实收以账单收款为准同步 CHARGE 流水（账单口径实收 = 押金已收 − 非账单渠道已收）
        const nonBillCharged = await this.depositService.nonBillChargeTotal(
          deposit.id,
          manager,
        );
        await this.depositService.syncChargeFromBill(
          deposit.id,
          subMoney(deposit.paidAmount, nonBillCharged),
          manager,
          operatorId,
        );
      }
    }

    const deposits = await this.depositService.findByLeaseId(lease.id, manager);
    const items: Array<Partial<ReceivableDraft>> = [];
    const snapshots = new Map<string, DepositBillSnapshot>();
    let refundedAmount = 0;
    let remainingRoomDeposit = transferRoomDeposit ?? 0;
    for (const deposit of deposits) {
      let available = depositAvailable({
        ...deposit,
        deductedAmount: deposit.deductedAmount ?? 0,
        refundedAmount: deposit.refundedAmount ?? 0,
      });
      const updated =
        await this.settlementBills.reconcileDepositBillForCheckout(
          deposit,
          manager,
        );
      for (const snapshot of updated) snapshots.set(snapshot.billId, snapshot);
      if (
        deposit.type === DepositType.ROOM &&
        transferRoomDeposit !== undefined
      ) {
        const carried = Math.min(remainingRoomDeposit, available);
        remainingRoomDeposit = subMoney(remainingRoomDeposit, carried);
        available = subMoney(available, carried);
      }
      if (available <= 0) continue;
      items.push({
        category: BillCategory.DEPOSIT,
        depositType: deposit.type,
        name: `应退押金（${deposit.type === DepositType.KEY ? '钥匙押金' : '房租押金'}）`,
        amount: -available,
        periodStart: terminateDate,
        periodEnd: terminateDate,
      });
      await this.depositService.refundForCheckout(
        {
          depositId: deposit.id,
          leaseId: lease.id,
          amount: available,
          method: refundMethod ?? PaymentMethod.BANK_TRANSFER,
          operatorId,
          checkoutId,
        },
        manager,
      );
      refundedAmount = addMoney(refundedAmount, available);
    }
    if (remainingRoomDeposit > 0)
      items.push({
        category: BillCategory.DEPOSIT,
        depositType: DepositType.ROOM,
        name: '新房押金补差',
        amount: remainingRoomDeposit,
        periodStart: terminateDate,
        periodEnd: terminateDate,
      });
    if (snapshots.size)
      await manager.query(
        'INSERT INTO checkout_deposit_snapshots (snapshots,"checkoutId") VALUES ($1::jsonb,$2)',
        [JSON.stringify([...snapshots.values()]), checkoutId],
      );
    return { items, refundedAmount };
  }
}
