import { groupById } from '../../../common/utils/group-by-id';
import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import {
  resolveDepositStatus,
  summarizeDepositTransactions,
} from './deposit.util';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { paginate } from '../../../common/utils/paginate';
import { recordedSince } from '../../../shared/database/postgres-time';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import { ListLandlordDepositsQueryDto } from '../dto/list-landlord-deposits-query.dto';
import {
  LandlordDepositTransaction,
  LandlordDepositTransactionType,
} from '../entities/landlord-deposit-transaction.entity';
import {
  LandlordDeposit,
  LandlordDepositStatus,
} from '../entities/landlord-deposit.entity';

/** 创建付房东押金入参 */
export type CreateLandlordDepositInput = {
  masterLeaseId: string;
  amount: number;
  note?: string | null;
};

/** 记录押金流水入参 */
export type RecordLandlordDepositTransactionInput = {
  landlordDepositId: string;
  type: LandlordDepositTransactionType;
  amount: number;
  method?: PaymentMethod | null;
  paidAt?: Date;
  operatorId?: string | null;
  /** 押金应付付款流水 id（付款经 Disbursement 回写时记录，结转/迁入为空） */
  disbursementId?: string | null;
  note?: string | null;
};

/**
 * 付房东押金持久化服务：押金记录创建/查询 + 流水记录 + 金额快照重算。
 * 金额字段（paidAmount/deductedAmount/refundedAmount）始终由流水汇总推导，
 * 状态按 §4.3 判定表推导（处置基准是实收 paidAmount）。
 */
@Injectable()
export class LandlordDepositService {
  constructor(private readonly dataSource: DataSource) {}

  /** 付房东押金台账：分页，含拿房合同/公寓/房东与流水（按创建时间倒序，流水按时间正序） */
  async list(
    query: ListLandlordDepositsQueryDto,
  ): Promise<PaginatedResult<LandlordDeposit>> {
    const page = await paginate(
      this.deposits(),
      {
        where: { ...(query.status ? { status: query.status } : {}) },
        relations: {
          masterLease: { apartment: true, landlord: true },
        },
        order: { createdAt: 'DESC', id: 'DESC' },
      },
      query.page,
      query.pageSize,
    );
    if (!page.items.length) return page;
    const transactions = await this.transactions().find({
      where: { landlordDepositId: In(page.items.map((item) => item.id)) },
      order: { paidAt: 'ASC', id: 'ASC' },
    });
    const grouped = groupById(transactions, (row) => row.landlordDepositId);
    for (const item of page.items)
      item.transactions = grouped.get(item.id) ?? [];
    return page;
  }

  /** 新建押金记录（初始 UNPAID） */
  create(
    input: CreateLandlordDepositInput,
    manager?: EntityManager,
  ): Promise<LandlordDeposit> {
    return this.deposits(manager).save(
      this.deposits(manager).create({
        ...input,
        status: LandlordDepositStatus.UNPAID,
      }),
    );
  }

  /** 同步合同约定押金金额，实收和退款仍从流水推导。 */
  async setContractAmount(id: string, amount: number, manager: EntityManager) {
    const deposit = await this.deposits(manager).findOneBy({
      masterLeaseId: id,
    });
    if (!deposit) {
      if (!amount) return null;
      return this.create({ masterLeaseId: id, amount }, manager);
    }
    if (deposit.amount !== amount) {
      await this.deposits(manager).update(deposit.id, { amount });
      await this.refresh(deposit.id, manager);
    }
    return deposit;
  }

  /** 查拿房合同的押金记录（每份合同一份） */
  findByMasterLease(
    masterLeaseId: string,
    manager?: EntityManager,
  ): Promise<LandlordDeposit | null> {
    return this.deposits(manager).findOne({
      where: { masterLeaseId },
      order: { createdAt: 'DESC' },
    });
  }

  /** 付款冲正前置检查：调用方须先锁父拿房合同；已回收、扣减或结转的押金不可再冲减实付。 */
  async assertReversibleByMasterLease(
    masterLeaseId: string,
    manager: EntityManager,
  ): Promise<void> {
    const deposit = await this.deposits(manager).findOne({
      where: { masterLeaseId },
      order: { createdAt: 'DESC' },
      lock: { mode: 'pessimistic_write' },
    });
    if (deposit && (deposit.refundedAmount > 0 || deposit.deductedAmount > 0))
      throw new BadRequestException(
        '房东押金已回收、扣减或结转，请先撤销对应处置后再冲正原付款',
      );
  }

  /** 查押金及其流水 */
  async getWithTransactions(
    masterLeaseId: string,
    manager?: EntityManager,
  ): Promise<
    (LandlordDeposit & { transactions: LandlordDepositTransaction[] }) | null
  > {
    const deposit = await this.findByMasterLease(masterLeaseId, manager);
    if (!deposit) return null;
    const transactions = await this.transactions(manager).find({
      where: { landlordDepositId: deposit.id },
      order: { paidAt: 'ASC' },
    });
    return { ...deposit, transactions };
  }

  /**
   * 按押金应付账单口径同步台账实付：expensePaid 为该押金在应付账单上的累计实付，
   * 目标已付 = 非账单渠道已付（结转/迁入等无 disbursementId 的 PAY）+ expensePaid；
   * 差额记 PAY 流水（流水是唯一事实源，正负增量均可追溯）。
   */
  async syncPayFromExpense(
    masterLeaseId: string,
    expensePaid: number,
    manager?: EntityManager,
    disbursement?: {
      id: string;
      method: PaymentMethod;
      paidAt: Date;
      operatorId: string | null;
    } | null,
  ): Promise<void> {
    const deposit = await this.findByMasterLease(masterLeaseId, manager);
    if (!deposit) return;
    const transactions = await this.transactions(manager).find({
      where: { landlordDepositId: deposit.id },
    });
    const paid = addMoney(
      ...transactions
        .filter(
          (transaction) =>
            transaction.type === LandlordDepositTransactionType.PAY,
        )
        .map((transaction) => transaction.amount),
    );
    const nonExpensePaid = addMoney(
      ...transactions
        .filter(
          (transaction) =>
            transaction.type === LandlordDepositTransactionType.PAY &&
            !transaction.disbursementId,
        )
        .map((transaction) => transaction.amount),
    );
    const delta = subMoney(addMoney(nonExpensePaid, expensePaid), paid);
    if (delta !== 0) {
      await this.recordTransaction(
        {
          landlordDepositId: deposit.id,
          type: LandlordDepositTransactionType.PAY,
          amount: delta,
          method: disbursement?.method ?? null,
          paidAt: disbursement?.paidAt,
          operatorId: disbursement?.operatorId ?? null,
          disbursementId: disbursement?.id ?? null,
          note: delta > 0 ? '押金应付付款' : '押金应付付款冲回',
        },
        manager,
      );
      return;
    }
    await this.refresh(deposit.id, manager);
  }

  /** 记录一笔流水并重算押金快照（金额与状态由流水推导） */
  async recordTransaction(
    input: RecordLandlordDepositTransactionInput,
    manager?: EntityManager,
  ): Promise<LandlordDepositTransaction> {
    const transaction = await this.transactions(manager).save(
      this.transactions(manager).create({
        landlordDepositId: input.landlordDepositId,
        type: input.type,
        amount: input.amount,
        method: input.method ?? null,
        paidAt: input.paidAt ?? new Date(),
        operatorId: input.operatorId ?? null,
        disbursementId: input.disbursementId ?? null,
        note: input.note ?? null,
      }),
    );
    await this.refresh(input.landlordDepositId, manager);
    return transaction;
  }

  /** 按流水重算押金金额快照与状态（共享 §4.3 判定表实现） */
  async refresh(depositId: string, manager?: EntityManager): Promise<void> {
    const deposit = await this.deposits(manager).findOne({
      where: { id: depositId },
    });
    if (!deposit) return;
    const transactions = await this.transactions(manager).find({
      where: { landlordDepositId: depositId },
    });
    const snapshot = summarizeDepositTransactions(transactions, {
      paid: LandlordDepositTransactionType.PAY,
      deducted: LandlordDepositTransactionType.DEDUCT,
      refunded: LandlordDepositTransactionType.RECOVER,
    });
    const status = resolveDepositStatus(snapshot, deposit.amount, {
      unpaid: LandlordDepositStatus.UNPAID,
      deducted: LandlordDepositStatus.DEDUCTED,
      refunded: LandlordDepositStatus.REFUNDED,
      partial: LandlordDepositStatus.PARTIAL,
      paid: LandlordDepositStatus.PAID,
    });

    await this.deposits(manager).update(depositId, { ...snapshot, status });
  }

  private deposits(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(LandlordDeposit);
  }

  private transactions(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(
      LandlordDepositTransaction,
    );
  }
}

export function landlordSettlementSince(
  manager: EntityManager,
  masterLeaseId: string,
  since: Date,
) {
  return manager.getRepository(LandlordDepositTransaction).findOne({
    where: {
      landlordDeposit: { masterLeaseId },
      type: In([
        LandlordDepositTransactionType.DEDUCT,
        LandlordDepositTransactionType.RECOVER,
      ]),
      createdAt: recordedSince(since),
    },
    select: { id: true },
  });
}
