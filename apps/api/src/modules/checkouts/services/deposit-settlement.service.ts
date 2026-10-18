import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { allocateDepositShares, PaymentsService } from '../../bills';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../../bills/entities/bill-item.entity';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  Deposit,
  DepositStatus,
  DepositType,
} from '../../leases/entities/deposit.entity';
import { DepositTransactionType } from '../../leases/entities/deposit-transaction.entity';
import { Lease } from '../../leases/entities/lease.entity';
import { DepositService } from '../../leases';
import type { DepositSettlementResult } from './checkout-settlement.types';

/**
 * 退租结算中的押金处理：把已收押金全额记为 REFUND 并产出结算账单负项，
 * 同时作废不再收取的押金应收。Phase 3 再将数据写入收敛到 leases 的公开方法。
 */
@Injectable()
export class DepositSettlementService {
  constructor(
    private readonly depositService: DepositService,
    private readonly paymentsService: PaymentsService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /**
   * 押金退出：每笔已收押金全额记 REFUND 并产出结算账单负项。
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
    const items: Array<Partial<BillItem>> = [];
    let refundedAmount = 0;
    for (const deposit of deposits) {
      await this.voidDepositBillIfOpen(deposit, manager);
      if (deposit.paidAmount <= 0) {
        if (deposit.status === DepositStatus.UNPAID) {
          await this.depositService.remove(deposit.id, manager);
        }
        continue;
      }
      items.push({
        category: BillCategory.DEPOSIT,
        name: `应退押金（${deposit.type === DepositType.KEY ? '钥匙押金' : '房租押金'}）`,
        amount: -deposit.paidAmount,
        periodStart: terminateDate,
        periodEnd: terminateDate,
      });
      await this.depositService.recordTransaction(
        {
          depositId: deposit.id,
          type: DepositTransactionType.REFUND,
          amount: deposit.paidAmount,
          method: refundMethod ?? PaymentMethod.BANK_TRANSFER,
          operatorId,
          checkoutId,
          note: '退租清算：按已收押金全额退付，扣减见结算账单',
        },
        manager,
      );
      refundedAmount = addMoney(refundedAmount, deposit.paidAmount);
      await this.outbox.record(
        {
          eventType: DomainEventType.DepositSettled,
          aggregateType: AggregateType.Deposit,
          aggregateId: deposit.id,
          payload: { depositId: deposit.id, leaseId: lease.id },
        },
        manager,
      );
    }
    return { items, refundedAmount };
  }

  /**
   * 作废未结清的押金应收（条目清零留痕；已结清部分保留）。
   * 存量独立押金账单整单作废；首期合并账单仅收敛押金条目为账单口径已收额
   * （退租后押金不再收取，租金条目不受影响），并重算账单总额与状态。
   */
  private async voidDepositBillIfOpen(
    deposit: Deposit,
    manager: EntityManager,
  ) {
    if (!deposit.billId) return;
    const bill = await manager.getRepository(Bill).findOne({
      where: { id: deposit.billId },
      relations: { items: true, payments: true },
    });
    if (
      !bill ||
      (bill.status !== BillStatus.UNPAID && bill.status !== BillStatus.PENDING)
    ) {
      return;
    }
    if (bill.source === BillSource.DEPOSIT) {
      await manager
        .getRepository(BillItem)
        .update({ billId: bill.id }, { amount: 0 });
      await manager.getRepository(Bill).update(bill.id, {
        status: BillStatus.VOID,
        totalAmount: 0,
      });
      return;
    }
    if (!deposit.itemId) return;
    const item = (bill.items ?? []).find(
      (candidate) => candidate.id === deposit.itemId,
    );
    if (!item) return;
    const netPaidAmount = addMoney(
      bill.openingPaidAmount ?? 0,
      ...bill.payments.map((payment) =>
        addMoney(payment.amount, payment.discountAmount),
      ),
    );
    const share = allocateDepositShares(bill.items ?? [], netPaidAmount).get(
      deposit.itemId,
    );
    await manager
      .getRepository(BillItem)
      .update(item.id, { amount: share ?? 0 });
    await this.paymentsService.refreshBillTotals(bill.id, manager);
  }
}
