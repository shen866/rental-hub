import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, Raw } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import {
  resolveDepositStatus,
  summarizeDepositTransactions,
} from '../../../common/utils/deposit.util';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { paginate } from '../../../common/utils/paginate';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { ListDepositsQueryDto } from '../dto/list-deposits-query.dto';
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
  paymentId?: string | null;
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

  /** 收租客押金台账（分页；含租约房间/租客与流水） */
  async list(query: ListDepositsQueryDto): Promise<PaginatedResult<Deposit>> {
    return paginate(
      this.deposits(),
      {
        where: {
          ...(query.status ? { status: query.status } : {}),
          lease: {
            importHandover: Raw(
              (alias) =>
                `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
            ),
          },
        },
        relations: {
          lease: { room: true, tenant: true },
          transactions: true,
        },
        order: { createdAt: 'DESC', transactions: { createdAt: 'ASC' } },
      },
      query.page,
      query.pageSize,
    );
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

  /** 账单关联的全部押金（一张首期账单可同时挂房间/钥匙两笔），按创建顺序 */
  listByBillId(billId: string, manager?: EntityManager): Promise<Deposit[]> {
    return this.deposits(manager).find({
      where: { billId },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }

  /** 非账单渠道的已收合计（续租结转、历史迁入期初等流水，无收款流水关联） */
  async nonBillChargeTotal(
    depositId: string,
    manager?: EntityManager,
  ): Promise<number> {
    const transactions = await this.transactions(manager).find({
      where: { depositId, type: DepositTransactionType.CHARGE },
    });
    return addMoney(
      ...transactions
        .filter((transaction) => !transaction.paymentId)
        .map((transaction) => transaction.amount),
    );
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
        paymentId: input.paymentId ?? null,
        note: input.note ?? null,
      }),
    );
    await this.refresh(input.depositId, manager);
    return transaction;
  }

  /**
   * 按账单口径同步押金实收流水：billShare 为该押金在关联账单上分摊到的累计实收，
   * 目标实收 = 非账单渠道已收（续租结转等） + billShare；差额记 CHARGE 流水
   * （流水是唯一事实源，正负增量均可追溯）。
   */
  async syncChargeFromBill(
    depositId: string,
    billShare: number,
    manager?: EntityManager,
    operatorId?: string | null,
    paymentId?: string | null,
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
    const nonBillCharged = addMoney(
      ...transactions
        .filter(
          (transaction) =>
            transaction.type === DepositTransactionType.CHARGE &&
            !transaction.paymentId,
        )
        .map((transaction) => transaction.amount),
    );
    const delta = subMoney(addMoney(nonBillCharged, billShare), charged);
    if (delta !== 0) {
      await this.recordTransaction(
        {
          depositId,
          type: DepositTransactionType.CHARGE,
          amount: delta,
          operatorId: operatorId ?? null,
          paymentId,
          note: delta > 0 ? '押金账单收款' : '押金账单收款冲回',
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
    const snapshot = summarizeDepositTransactions(transactions, {
      paid: DepositTransactionType.CHARGE,
      deducted: DepositTransactionType.DEDUCT,
      refunded: DepositTransactionType.REFUND,
    });
    const status = resolveDepositStatus(snapshot, deposit.amount, {
      unpaid: DepositStatus.UNPAID,
      deducted: DepositStatus.DEDUCTED,
      refunded: DepositStatus.REFUNDED,
      partial: DepositStatus.PARTIAL,
      paid: DepositStatus.PAID,
    });

    await this.deposits(manager).update(depositId, { ...snapshot, status });
  }

  async remove(id: string, manager?: EntityManager): Promise<void> {
    await this.deposits(manager).delete(id);
  }
}
