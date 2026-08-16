import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { Payment, PaymentMethod } from '../../bills/entities/payment.entity';
import { PaymentsService } from '../../bills/services/payments.service';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../entities/deposit-transaction.entity';
import { Deposit, DepositStatus } from '../entities/deposit.entity';
import { depositAvailable, DepositService } from './deposit.service';

/** 押金清算入参 */
export type SettleDepositInput = {
  operatorId: string;
  refundMethod?: PaymentMethod;
  note?: string;
};

/** 押金清算结果 */
export type SettleDepositResult = {
  deposits: Deposit[];
  deductTransactions: DepositTransaction[];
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
};

/** 未处置（仍可随账单联动）的押金状态 */
const UNDISTRIBUTED_DEPOSIT_STATUSES = [
  DepositStatus.UNPAID,
  DepositStatus.PARTIAL,
  DepositStatus.PAID,
];

/**
 * 收租客押金清算（deposit.settle，§5.3 第 5 步）：
 * 可抵总额 = 未结账单余额合计（按账期从旧到新）；
 * 押金可用额 = paidAmount − 已抵 − 已退（相对实收）；
 * 抵扣逐项落 Payment(DEPOSIT_DEDUCT) 走 refreshBillTotals 结清账单 + DepositTransaction.DEDUCT；
 * 余款记 REFUND 退租客；押金不足时未结账单改标 source=SETTLEMENT 作尾账继续追缴（不新建重复账单）。
 * 供退租编排与独立端点共用，须在事务内调用。
 */
@Injectable()
export class SettleDepositService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly depositService: DepositService,
    private readonly paymentsService: PaymentsService,
  ) {}

  private bills(manager: EntityManager) {
    return manager.getRepository(Bill);
  }

  private payments(manager: EntityManager) {
    return manager.getRepository(Payment);
  }

  /** 独立入口（deposit.settle 端点）：自带事务 */
  async execute(
    organizationId: string,
    leaseId: string,
    input: SettleDepositInput,
  ): Promise<SettleDepositResult> {
    return this.dataSource.transaction((manager) =>
      this.settle(organizationId, leaseId, input, manager),
    );
  }

  /** 清算核心：在给定事务内完成抵扣 → 退款 → 尾账改标 */
  async settle(
    organizationId: string,
    leaseId: string,
    input: SettleDepositInput,
    manager: EntityManager,
  ): Promise<SettleDepositResult> {
    // 存量兼容：未处置押金按既有 paidAmount 快照补记 CHARGE 流水（流水是唯一事实源）
    const initialDeposits = await this.depositService.findByLeaseId(
      leaseId,
      manager,
    );
    for (const deposit of initialDeposits) {
      if (UNDISTRIBUTED_DEPOSIT_STATUSES.includes(deposit.status)) {
        await this.depositService.syncChargeFromBill(
          deposit.id,
          deposit.paidAmount,
          manager,
          input.operatorId,
        );
      }
    }
    const deposits = await this.depositService.findByLeaseId(leaseId, manager);

    // 未结账单（剔除作废/已结清/已核销），抵扣顺序 = 按账期从旧到新
    const openBills = await this.bills(manager).find({
      where: {
        organizationId,
        leaseId,
        status: Not(
          In([BillStatus.VOID, BillStatus.PAID, BillStatus.WRITTEN_OFF]),
        ),
      },
      order: { billingDate: 'ASC' },
    });
    // 押金账单不由押金抵扣（未收足部分并入尾账追缴）；PENDING 账单读数不齐不参与抵扣
    const deductibleBills = openBills.filter(
      (bill) =>
        bill.source !== BillSource.DEPOSIT && bill.status === BillStatus.UNPAID,
    );
    const unpaidBeforeAmount = addMoney(
      ...openBills
        .filter((bill) => bill.source !== BillSource.DEPOSIT)
        .map((bill) =>
          Math.max(0, subMoney(bill.totalAmount, bill.paidAmount)),
        ),
    );

    // 逐账单抵扣：Payment(DEPOSIT_DEDUCT) + DepositTransaction.DEDUCT
    const availableByDeposit = new Map<string, number>(
      deposits.map((deposit) => [deposit.id, depositAvailable(deposit)]),
    );
    let deductedAmount = 0;
    const deductTransactions: DepositTransaction[] = [];
    for (const bill of deductibleBills) {
      let billRemaining = subMoney(bill.totalAmount, bill.paidAmount);
      while (billRemaining > 0) {
        const deposit = deposits.find(
          (item) => (availableByDeposit.get(item.id) ?? 0) > 0,
        );
        if (!deposit) break;
        const apply = round2(
          Math.min(availableByDeposit.get(deposit.id) ?? 0, billRemaining),
        );
        const payment = await this.payments(manager).save(
          this.payments(manager).create({
            billId: bill.id,
            recordedById: input.operatorId,
            amount: apply,
            waiverAmount: 0,
            method: PaymentMethod.DEPOSIT_DEDUCT,
            paidAt: new Date(),
            note: input.note ?? '押金抵扣',
          }),
        );
        await this.paymentsService.refreshBillTotals(bill.id, manager);
        const transaction = await this.depositService.recordTransaction(
          {
            depositId: deposit.id,
            type: DepositTransactionType.DEDUCT,
            amount: apply,
            method: PaymentMethod.DEPOSIT_DEDUCT,
            paymentId: payment.id,
            operatorId: input.operatorId,
            note: input.note ?? '押金抵扣未结账单',
          },
          manager,
        );
        deductTransactions.push(transaction);
        availableByDeposit.set(
          deposit.id,
          subMoney(availableByDeposit.get(deposit.id) ?? 0, apply),
        );
        billRemaining = subMoney(billRemaining, apply);
        deductedAmount = addMoney(deductedAmount, apply);
      }
    }

    // 余款退租客（REFUND 流水，按押金逐笔）
    let refundedAmount = 0;
    const refundTransactions: DepositTransaction[] = [];
    const refreshedDeposits = await this.depositService.findByLeaseId(
      leaseId,
      manager,
    );
    for (const deposit of refreshedDeposits) {
      const available = depositAvailable(deposit);
      if (available <= 0) continue;
      const transaction = await this.depositService.recordTransaction(
        {
          depositId: deposit.id,
          type: DepositTransactionType.REFUND,
          amount: available,
          method: input.refundMethod ?? PaymentMethod.BANK_TRANSFER,
          operatorId: input.operatorId,
          note: input.note ?? '退租清算：退还租客',
        },
        manager,
      );
      refundTransactions.push(transaction);
      refundedAmount = addMoney(refundedAmount, available);
    }

    // 押金不足：仍未结清的账单改标 source=SETTLEMENT 作尾账继续追缴（含未收足押金账单，不新建重复账单）
    const remainingBills = await this.bills(manager).find({
      where: {
        organizationId,
        leaseId,
        status: Not(
          In([BillStatus.VOID, BillStatus.PAID, BillStatus.WRITTEN_OFF]),
        ),
      },
    });
    const settlementBillIds: string[] = [];
    let outstandingAmount = 0;
    for (const bill of remainingBills) {
      const remaining = subMoney(bill.totalAmount, bill.paidAmount);
      if (remaining <= 0) continue;
      if (bill.source !== BillSource.SETTLEMENT) {
        await this.bills(manager).update(bill.id, {
          source: BillSource.SETTLEMENT,
        });
      }
      settlementBillIds.push(bill.id);
      outstandingAmount = addMoney(outstandingAmount, remaining);
    }

    const finalDeposits = await this.depositService.findByLeaseId(
      leaseId,
      manager,
    );
    return {
      deposits: finalDeposits,
      deductTransactions,
      refundTransactions,
      unpaidBeforeAmount,
      deductedAmount,
      refundedAmount,
      outstandingAmount,
      settlementBillIds,
    };
  }
}

/** 两位小数取舍（抵扣分摊用） */
const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;
