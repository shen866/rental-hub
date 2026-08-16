import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { PaymentMethod } from '../../bills/entities/payment.entity';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../entities/deposit-transaction.entity';
import {
  Deposit,
  DepositStatus,
  DepositType,
} from '../entities/deposit.entity';

/** 创建押金入参 */
export type CreateDepositInput = {
  organizationId: string;
  leaseId: string;
  billId?: string | null;
  type: DepositType;
  amount: number;
};

/** 记录押金流水入参 */
export type RecordDepositTransactionInput = {
  depositId: string;
  type: DepositTransactionType;
  amount: number;
  method?: PaymentMethod | null;
  operatorId?: string | null;
  paymentId?: string | null;
  note?: string | null;
};

/** 押金可用额 = 实收 − 已抵 − 已退（处置基准是实收 paidAmount，§4.3） */
export const depositAvailable = (
  deposit: Pick<Deposit, 'paidAmount' | 'deductedAmount' | 'refundedAmount'>,
): number =>
  subMoney(
    subMoney(deposit.paidAmount, deposit.deductedAmount),
    deposit.refundedAmount,
  );

/**
 * 押金持久化服务：向 bills 等模块提供押金的创建/查询/流水记录/删除入口，
 * 避免它们直接操作 Deposit 仓库造成反向耦合。
 * 金额字段（paidAmount/deductedAmount/refundedAmount）始终由 DepositTransaction 流水汇总推导，
 * 状态按 §4.3 判定表推导。
 *
 * 存量数据兼容（代码层兼容，代替离线回填）：改造前的存量 Deposit 行没有流水，
 * 首次触发重算（押金账单收款联动 syncChargeFromBill / 退租清算）时按账单实收或
 * 既有 paidAmount 快照补记一条 CHARGE 差额流水，使流水成为唯一事实源。
 * 选择代码层兼容而非迁移回填的理由：本项目 synchronize 自动建表、无迁移管道，
 * 且存量行的 billId/paidAmount 快照足以在首次触算时按需补记，无需离线脚本。
 */
@Injectable()
export class DepositService {
  constructor(private readonly dataSource: DataSource) {}

  private deposits(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Deposit);
  }

  private transactions(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(DepositTransaction);
  }

  /** 组织押金台账：含租约/房间/租客与流水（按创建时间倒序，流水按时间正序） */
  listByOrg(orgId: string, status?: DepositStatus): Promise<Deposit[]> {
    return this.deposits().find({
      where: { organizationId: orgId, ...(status ? { status } : {}) },
      relations: { lease: { room: true, tenant: true }, transactions: true },
      order: { createdAt: 'DESC', transactions: { createdAt: 'ASC' } },
    });
  }

  /** 新建押金记录（初始 UNPAID） */
  create(input: CreateDepositInput, manager?: EntityManager): Promise<Deposit> {
    return this.deposits(manager).save(
      this.deposits(manager).create({
        ...input,
        billId: input.billId ?? null,
        status: DepositStatus.UNPAID,
      }),
    );
  }

  /** 按账单查押金 */
  findByBillId(
    billId: string,
    manager?: EntityManager,
  ): Promise<Deposit | null> {
    return this.deposits(manager).findOne({ where: { billId } });
  }

  /** 查租约的全部押金（按创建顺序，先房租押金后钥匙押金） */
  findByLeaseId(leaseId: string, manager?: EntityManager): Promise<Deposit[]> {
    return this.deposits(manager).find({
      where: { leaseId },
      order: { createdAt: 'ASC' },
    });
  }

  /** 查押金及其流水 */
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

  /** 记录一笔流水并重算押金快照（金额与状态由流水推导） */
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

  /**
   * 把押金账单的实收金额同步为 CHARGE 流水（存量行按需补记差额），
   * 使「押金实收 = ΣCHARGE 流水」恒成立；仅用于未处置（UNPAID/PARTIAL/PAID）的押金
   */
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

  /** 按流水重算押金金额快照与状态（§4.3 判定表，处置基准是实收 paidAmount） */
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
      // 混合处置终态优先级 DEDUCTED > REFUNDED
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

  /** 删除押金记录 */
  async remove(id: string, manager?: EntityManager): Promise<void> {
    await this.deposits(manager).delete(id);
  }
}
