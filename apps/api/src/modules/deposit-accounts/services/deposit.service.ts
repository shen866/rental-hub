import { managedLeaseHandover, issuedKeyDepositIds } from '../../leases';
import { groupById } from '../../../common/utils/group-by-id';
import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In, Raw } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import {
  depositAvailable,
  resolveDepositStatus,
  summarizeDepositTransactions,
} from './deposit.util';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { paginate } from '../../../common/utils/paginate';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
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
  constructor(
    private readonly dataSource: DataSource,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 收租客押金台账（分页；含租约房间/租客与流水） */
  async list(query: ListDepositsQueryDto): Promise<PaginatedResult<Deposit>> {
    const page = await paginate(
      this.deposits(),
      {
        where: {
          ...(query.heldKeys === 'true'
            ? {
                type: DepositType.KEY,
                paidAmount: Raw(
                  (alias) =>
                    alias +
                    ' > "Deposit"."refundedAmount" + "Deposit"."deductedAmount"',
                ),
              }
            : {}),
          ...(query.status ? { status: query.status } : {}),
          lease: {
            importHandover: managedLeaseHandover(),
          },
        },
        relations: {
          lease: { room: true, tenant: true },
        },
        order: { createdAt: 'DESC', id: 'DESC' },
      },
      query.page,
      query.pageSize,
    );
    if (!page.items.length) return page;
    const transactions = await this.transactions().find({
      where: { depositId: In(page.items.map((item) => item.id)) },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    const grouped = groupById(transactions, (row) => row.depositId);
    for (const item of page.items)
      item.transactions = grouped.get(item.id) ?? [];
    return page;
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

  /** 同步合同约定押金金额，实收和退款仍从流水推导。 */
  async setContractAmount(id: string, amount: number, manager: EntityManager) {
    const deposit = await this.deposits(manager).findOneBy({
      leaseId: id,
      type: DepositType.ROOM,
    });
    if (!deposit) {
      if (!amount) return null;
      return this.create(
        { leaseId: id, amount, type: DepositType.ROOM },
        manager,
      );
    }
    if (deposit.amount !== amount) {
      await this.deposits(manager).update(deposit.id, { amount });
      await this.refresh(deposit.id, manager);
    }
    return deposit;
  }

  async unlinkUnpaidInitial(manager: EntityManager, leaseId: string) {
    await manager
      .getRepository(Deposit)
      .update(
        { leaseId, type: DepositType.ROOM, paidAmount: 0 },
        { billId: null },
      );
  }
  /** 按真实押金余额建立期初台账，历史收款只作快照、不计入当日现金流。 */
  async createOpeningBalance(
    manager: EntityManager,
    input: CreateDepositInput & {
      paidAmount: number;
      cutoffDate: string;
      operatorId: string;
    },
  ) {
    const { leaseId, type, amount, paidAmount, cutoffDate, operatorId } = input;
    const label = type === DepositType.KEY ? '钥匙押金' : '押金';
    if (paidAmount < 0 || paidAmount > amount)
      throw new BadRequestException(`${label}实际余额必须在 0 与合同押金之间`);
    const deposit = await this.deposits(manager).save({
      leaseId,
      type,
      amount,
      paidAmount,
      refundedAmount: 0,
      deductedAmount: 0,
      status:
        paidAmount === 0
          ? DepositStatus.UNPAID
          : paidAmount < amount
            ? DepositStatus.PARTIAL
            : DepositStatus.PAID,
      note: `历史迁入，${label}期初余额（截止 ${cutoffDate}）`,
    });
    if (paidAmount > 0)
      await this.transactions(manager).save({
        depositId: deposit.id,
        type: DepositTransactionType.CHARGE,
        amount: paidAmount,
        method: null,
        operatorId,
        note: '历史迁入期初余额，非当日现金流水',
      });
    return deposit;
  }

  /** 账单关联的全部押金（一张首期账单可同时挂房间/钥匙两笔），按创建顺序 */
  listByBillId(billId: string, manager?: EntityManager): Promise<Deposit[]> {
    return this.deposits(manager).find({
      where: { billId },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }

  /** 补记原押金账单收款的方式与说明。 */
  async describeCharge(
    depositId: string,
    paymentId: string,
    method: PaymentMethod,
    note: string | undefined,
    manager: EntityManager,
  ) {
    await this.transactions(manager).update(
      { depositId, paymentId, type: DepositTransactionType.CHARGE },
      { method, note: note || '补收房租押金' },
    );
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

  leaseHistory(leaseId: string) {
    return this.deposits().find({
      where: { leaseId },
      relations: { transactions: true },
    });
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

  /** 账单落库后回写押金台账关联。 */
  async linkToBill(
    depositId: string,
    link: { billId: string },
    manager?: EntityManager,
  ): Promise<void> {
    await this.deposits(manager).update(depositId, link);
  }

  /** 收款退款/冲正前置检查：关联押金已退付、扣减或结转时拒绝，并按账单锁定押金行。 */
  async assertReversibleByBill(
    billId: string,
    manager: EntityManager,
  ): Promise<void> {
    const linkedDeposits = await this.deposits(manager).find({
      where: { billId },
      lock: { mode: 'pessimistic_write' },
    });
    const issued = await issuedKeyDepositIds(
      manager,
      linkedDeposits
        .filter((deposit) => deposit.type === DepositType.KEY)
        .map((deposit) => deposit.id),
    );
    for (const deposit of linkedDeposits) {
      if (issued.has(deposit.id))
        throw new BadRequestException('发放钥匙的押金请通过退还钥匙办理');
      if (deposit.refundedAmount > 0 || deposit.deductedAmount > 0)
        throw new BadRequestException(
          '押金已退付、扣减或结转，请先撤销对应处置后再退款或冲正原收款',
        );
    }
  }

  /**
   * 退租押金退付：按剩余可退押金记 REFUND，并由押金归属模块发布 DepositSettled。
   */
  async refundForCheckout(
    input: {
      depositId: string;
      leaseId: string;
      amount: number;
      method: PaymentMethod;
      operatorId?: string | null;
      checkoutId: string;
      note?: string | null;
    },
    manager?: EntityManager,
  ): Promise<void> {
    await this.recordTransaction(
      {
        depositId: input.depositId,
        type: DepositTransactionType.REFUND,
        amount: input.amount,
        method: input.method,
        operatorId: input.operatorId ?? null,
        checkoutId: input.checkoutId,
        note: input.note ?? '退租清算：按剩余可退押金退付，扣减见结算账单',
      },
      manager,
    );
    await this.outbox.record(
      {
        eventType: DomainEventType.DepositSettled,
        aggregateType: AggregateType.Deposit,
        aggregateId: input.depositId,
        payload: { depositId: input.depositId, leaseId: input.leaseId },
      },
      manager,
    );
  }

  /** 结算作废：按验收单负冲退付流水（负金额留痕），押金恢复可用后允许重新结算。 */
  async reverseCheckoutRefunds(
    checkoutId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const transactions = await this.transactions(manager).find({
      where: { checkoutId },
    });
    for (const transaction of transactions) {
      if (transaction.amount <= 0) continue;
      await this.recordTransaction(
        {
          depositId: transaction.depositId,
          type: transaction.type,
          amount: -transaction.amount,
          method: transaction.method ?? null,
          checkoutId,
          note: '结算作废冲回',
        },
        manager,
      );
    }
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
    // 冲正后余额可为零，流水仍需关联原台账，不能级联删除。
    if (await this.transactions(manager).existsBy({ depositId: id })) {
      await this.deposits(manager).softDelete(id);
      return;
    }
    await this.deposits(manager).delete(id);
  }

  private deposits(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Deposit);
  }

  private transactions(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(DepositTransaction);
  }
}

/** 自动续住时原样接续已有押金账户及其流水。 */
export function transferDepositAccounts(
  manager: EntityManager,
  previousId: string,
  successorId: string,
) {
  return manager
    .getRepository(Deposit)
    .update({ leaseId: previousId }, { leaseId: successorId });
}

export async function roomDepositAvailable(
  manager: EntityManager,
  leaseId: string,
) {
  const room = await manager
    .getRepository(Deposit)
    .findOneBy({ leaseId, type: DepositType.ROOM });
  return room ? depositAvailable(room) : 0;
}

export async function onlyUnfundedRoomDeposits(
  manager: EntityManager,
  leaseId: string,
) {
  const deposits = await manager.find(Deposit, {
    where: { leaseId },
    relations: { transactions: true },
  });
  return deposits.every(
    (d) =>
      d.type === DepositType.ROOM && !d.paidAmount && !d.transactions?.length,
  );
}
