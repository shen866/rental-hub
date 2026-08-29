import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { Payment } from '../../bills/entities/payment.entity';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { PaymentsService } from '../../bills/services/payments.service';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../entities/deposit-transaction.entity';
import { Deposit, DepositStatus } from '../entities/deposit.entity';
import { depositAvailable, DepositService } from './deposit.service';
import {
  AggregateType,
  DomainEventType,
} from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

export type SettleDepositInput = {
  operatorId: string;
  refundMethod?: PaymentMethod;
  note?: string;
};

export type SettleDepositResult = {
  deposits: Deposit[];
  deductTransactions: DepositTransaction[];
  refundTransactions: DepositTransaction[];
  unpaidBeforeAmount: number;
  deductedAmount: number;
  refundedAmount: number;
  outstandingAmount: number;
  settlementBillIds: string[];
};

const UNDISTRIBUTED_DEPOSIT_STATUSES = [
  DepositStatus.UNPAID,
  DepositStatus.PARTIAL,
  DepositStatus.PAID,
];

@Injectable()
export class SettleDepositService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly depositService: DepositService,
    private readonly paymentsService: PaymentsService,
    private readonly outbox: OutboxPublisher,
  ) {}

  private bills(manager: EntityManager) {
    return manager.getRepository(Bill);
  }

  private payments(manager: EntityManager) {
    return manager.getRepository(Payment);
  }

  async execute(
    leaseId: string,
    input: SettleDepositInput,
  ): Promise<SettleDepositResult> {
    return this.dataSource.transaction((manager) =>
      this.settle(leaseId, input, manager),
    );
  }

  async settle(
    leaseId: string,
    input: SettleDepositInput,
    manager: EntityManager,
  ): Promise<SettleDepositResult> {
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

    const openBills = await this.bills(manager).find({
      where: {
        leaseId,
        status: Not(
          In([BillStatus.VOID, BillStatus.PAID, BillStatus.WRITTEN_OFF]),
        ),
      },
      order: { billingDate: 'ASC' },
    });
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
            discountAmount: 0,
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

    const remainingBills = await this.bills(manager).find({
      where: {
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

    // 押金清算完成事件：本次实际发生扣款/退还的押金各发一条（同事务，ADR-002）
    const settledDepositIds = new Set<string>([
      ...deductTransactions.map((transaction) => transaction.depositId),
      ...refundTransactions.map((transaction) => transaction.depositId),
    ]);
    for (const depositId of settledDepositIds) {
      await this.outbox.record(
        {
          eventType: DomainEventType.DepositSettled,
          aggregateType: AggregateType.Deposit,
          aggregateId: depositId,
          payload: { depositId, leaseId },
        },
        manager,
      );
    }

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

const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;
