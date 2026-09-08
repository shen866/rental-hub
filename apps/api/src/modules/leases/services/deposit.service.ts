import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, Raw } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../entities/deposit-transaction.entity';
import {
  Deposit,
  DepositStatus,
  DepositType,
} from '../entities/deposit.entity';

export type CreateDepositInput = {
  leaseId: string;
  billId?: string | null;
  type: DepositType;
  amount: number;
};

export type RecordDepositTransactionInput = {
  depositId: string;
  type: DepositTransactionType;
  amount: number;
  method?: PaymentMethod | null;
  operatorId?: string | null;
  /** 退租结算关联的验收单（作废重算时按验收单负冲） */
  checkoutId?: string | null;
  note?: string | null;
};

@Injectable()
export class DepositService {
  constructor(private readonly dataSource: DataSource) {}

  private deposits(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Deposit);
  }

  private transactions(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(DepositTransaction);
  }

  list(status?: DepositStatus): Promise<Deposit[]> {
    return this.deposits().find({
      where: {
        ...(status ? { status } : {}),
        lease: {
          importHandover: Raw(
            (alias) =>
              `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
          ),
        },
      },
      relations: { lease: { room: true, tenant: true }, transactions: true },
      order: { createdAt: 'DESC', transactions: { createdAt: 'ASC' } },
    });
  }

  create(input: CreateDepositInput, manager?: EntityManager): Promise<Deposit> {
    return this.deposits(manager).save(
      this.deposits(manager).create({
        ...input,
        billId: input.billId ?? null,
        status: DepositStatus.UNPAID,
      }),
    );
  }

  findByBillId(
    billId: string,
    manager?: EntityManager,
  ): Promise<Deposit | null> {
    return this.deposits(manager).findOne({ where: { billId } });
  }

  findByLeaseId(leaseId: string, manager?: EntityManager): Promise<Deposit[]> {
    return this.deposits(manager).find({
      where: { leaseId },
      order: { createdAt: 'ASC' },
    });
  }

  async getWithTransactions(
    depositId: string,
    manager?: EntityManager,
  ): Promise<(Deposit & { transactions: DepositTransaction[] }) | null> {
    const deposit = await this.deposits(manager).findOne({
      where: { id: depositId },
    });
    if (!deposit) return null;
    const transactions = await this.transactions(manager).find({
      where: { depositId },
      order: { createdAt: 'ASC' },
    });
    return { ...deposit, transactions };
  }

  async recordTransaction(
    input: RecordDepositTransactionInput,
    manager?: EntityManager,
  ): Promise<DepositTransaction> {
    const transaction = await this.transactions(manager).save(
      this.transactions(manager).create({
        depositId: input.depositId,
        type: input.type,
        amount: input.amount,
        method: input.method ?? null,
        operatorId: input.operatorId ?? null,
        checkoutId: input.checkoutId ?? null,
        note: input.note ?? null,
      }),
    );
    await this.refresh(input.depositId, manager);
    return transaction;
  }

  async syncChargeFromBill(
    depositId: string,
    billPaidAmount: number,
    manager?: EntityManager,
    operatorId?: string | null,
  ): Promise<void> {
    const deposit = await this.deposits(manager).findOne({
      where: { id: depositId },
    });
    if (!deposit) return;
    const transactions = await this.transactions(manager).find({
      where: { depositId },
    });
    const charged = addMoney(
      ...transactions
        .filter(
          (transaction) => transaction.type === DepositTransactionType.CHARGE,
        )
        .map((transaction) => transaction.amount),
    );
    const delta = subMoney(billPaidAmount, charged);
    if (delta > 0) {
      await this.recordTransaction(
        {
          depositId,
          type: DepositTransactionType.CHARGE,
          amount: delta,
          operatorId: operatorId ?? null,
          note: '押金账单收款',
        },
        manager,
      );
      return;
    }
    await this.refresh(depositId, manager);
  }

  async refresh(depositId: string, manager?: EntityManager): Promise<void> {
    const deposit = await this.deposits(manager).findOne({
      where: { id: depositId },
    });
    if (!deposit) return;
    const transactions = await this.transactions(manager).find({
      where: { depositId },
    });
    const sumOf = (type: DepositTransactionType) =>
      addMoney(
        ...transactions
          .filter((transaction) => transaction.type === type)
          .map((transaction) => transaction.amount),
      );
    const paidAmount = sumOf(DepositTransactionType.CHARGE);
    const deductedAmount = sumOf(DepositTransactionType.DEDUCT);
    const refundedAmount = sumOf(DepositTransactionType.REFUND);

    const disposed = addMoney(deductedAmount, refundedAmount);
    let status: DepositStatus;
    if (paidAmount === 0) {
      status = DepositStatus.UNPAID;
    } else if (disposed >= paidAmount && deductedAmount > 0) {
      status = DepositStatus.DEDUCTED;
    } else if (disposed >= paidAmount) {
      status = DepositStatus.REFUNDED;
    } else if (paidAmount < deposit.amount) {
      status = DepositStatus.PARTIAL;
    } else {
      status = DepositStatus.PAID;
    }

    await this.deposits(manager).update(depositId, {
      paidAmount,
      deductedAmount,
      refundedAmount,
      status,
    });
  }

  async remove(id: string, manager?: EntityManager): Promise<void> {
    await this.deposits(manager).delete(id);
  }
}
