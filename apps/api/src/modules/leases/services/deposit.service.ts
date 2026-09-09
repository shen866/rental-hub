import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  resolveDepositStatus,
  summarizeDepositTransactions,
} from '../../../common/utils/deposit.util';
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

  /** 押金台账（含租约/房间/租客与流水，流水按时间正序） */
  list(status?: DepositStatus): Promise<Deposit[]> {
    return this.deposits().find({
      where: { ...(status ? { status } : {}) },
      relations: { lease: { room: true, tenant: true }, transactions: true },
      order: { createdAt: 'DESC', transactions: { createdAt: 'ASC' } },
    });
  }

  /** 创建押金记录（初始状态 UNPAID，金额快照由流水推导） */
  create(input: CreateDepositInput, manager?: EntityManager): Promise<Deposit> {
    return this.deposits(manager).save(
      this.deposits(manager).create({
        ...input,
        billId: input.billId ?? null,
        status: DepositStatus.UNPAID,
      }),
    );
  }

  /** 按账单查关联押金（收款联动用） */
  findByBillId(
    billId: string,
    manager?: EntityManager,
  ): Promise<Deposit | null> {
    return this.deposits(manager).findOne({ where: { billId } });
  }

  /** 按租约查全部押金（按创建时间正序） */
  findByLeaseId(leaseId: string, manager?: EntityManager): Promise<Deposit[]> {
    return this.deposits(manager).find({
      where: { leaseId },
      order: { createdAt: 'ASC' },
    });
  }

  /** 押金详情 + 全部流水（供详情页/结算使用） */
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

  /** 记录一笔流水并联动重算金额快照与状态（流水是唯一事实源） */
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
        paymentId: input.paymentId ?? null,
        note: input.note ?? null,
      }),
    );
    await this.refresh(input.depositId, manager);
    return transaction;
  }

  /** 押金实收与账单实收对齐：差额补记 CHARGE 流水（已多收不回冲） */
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

  /** 按流水重算押金金额快照与状态（共享 §4.3 判定表实现） */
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

  /** 物理删除押金记录（仅联动删除未支付押金记录场景使用） */
  async remove(id: string, manager?: EntityManager): Promise<void> {
    await this.deposits(manager).delete(id);
  }
}
