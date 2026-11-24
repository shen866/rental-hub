import { ManualSettlementRequiredException } from '../../../shared/manual-settlement-required.exception';
import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import {
  addMoney,
  depositAvailable,
  mulMoney,
  subMoney,
} from '../../../common/utils/money.util';
import { DepositType } from '../entities/deposit.entity';
import { DepositTransactionType } from '../entities/deposit-transaction.entity';
import { KeyIssue } from '../entities/key-issue.entity';
import { KeyMovement } from '../entities/key-movement.entity';
import { KeyRecord, KeyRecordAction } from '../entities/key-record.entity';
import { KeyRecordViewDto } from '../dto/key-record-view.dto';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { DepositService } from './deposit.service';

type KeyActionInput = {
  requestId: string;
  quantity: number;
  amount: number;
  method?: PaymentMethod;
  note?: string;
};

@Injectable()
export class KeyDepositsService {
  constructor(private readonly deposits: DepositService) {}

  /** 汇总实际余额和数量，旧资料缺少数量时保持未知，不编造发放事实。 */
  async snapshot(leaseId: string, manager: EntityManager) {
    const records = await manager
      .getRepository(KeyRecord)
      .find({ where: { leaseId }, order: { createdAt: 'DESC', id: 'DESC' } });
    const issues = await manager.getRepository(KeyIssue).findBy({ leaseId });
    const deposits = await this.deposits.findByLeaseId(leaseId, manager);
    const movements = issues.length
      ? await manager
          .getRepository(KeyMovement)
          .findBy({ issueId: In(issues.map((issue) => issue.id)) })
      : [];
    return summarizeKeys(
      records,
      issues,
      movements,
      deposits.filter((deposit) => deposit.type === DepositType.KEY),
    );
  }

  /** 发放时记录数量和手填押金，零押金也保留发放记录。 */
  async issue(
    leaseId: string,
    input: KeyActionInput,
    operatorId: string,
    manager: EntityManager,
  ) {
    const replay = await this.replay(
      leaseId,
      KeyRecordAction.ISSUE,
      input,
      manager,
    );
    if (replay) return replay;
    const deposit =
      input.amount > 0
        ? await this.deposits.create(
            { leaseId, type: DepositType.KEY, amount: input.amount },
            manager,
          )
        : null;
    return manager.getRepository(KeyRecord).save({
      id: input.requestId,
      leaseId,
      action: KeyRecordAction.ISSUE,
      quantity: input.quantity,
      amount: input.amount,
      method: input.amount > 0 ? (input.method ?? PaymentMethod.OTHER) : null,
      depositId: deposit?.id ?? null,
      operatorId,
      note: input.note?.trim() ?? null,
    });
  }

  /** 退还直接登记数量和实退金额，内部按余额分配押金，不要求用户选择批次。 */
  async returnKeys(
    leaseId: string,
    input: KeyActionInput,
    operatorId: string,
    manager: EntityManager,
  ) {
    const replay = await this.replay(
      leaseId,
      KeyRecordAction.RETURN,
      input,
      manager,
    );
    if (replay) return replay;
    const snapshot = await this.snapshot(leaseId, manager);
    this.assertReturn(
      input.quantity,
      input.amount,
      snapshot.holding,
      snapshot.balance,
    );
    const record = await manager.getRepository(KeyRecord).save({
      id: input.requestId,
      leaseId,
      action: KeyRecordAction.RETURN,
      quantity: input.quantity,
      amount: input.amount,
      method: input.amount > 0 ? (input.method ?? PaymentMethod.OTHER) : null,
      operatorId,
      note: input.note?.trim() ?? null,
    });
    await this.allocateDeposit(
      leaseId,
      input.amount,
      DepositTransactionType.REFUND,
      operatorId,
      manager,
      {
        method: input.method ?? PaymentMethod.OTHER,
        note: `退还钥匙 ${input.quantity} 把（记录 ${record.id}）`,
      },
    );
    return record;
  }

  /** 给实际收退款记录关联账单，零金额动作不创建现金流水。 */
  linkBill(id: string, billId: string, manager: EntityManager) {
    return manager.getRepository(KeyRecord).update(id, { billId });
  }

  /** 退租手填实际退钥匙和退押金，不退部分在结算中留存扣除事实。 */
  async prepareCheckout(
    leaseId: string,
    returnedCount: number | undefined,
    refundAmount: number | undefined,
    checkoutId: string,
    operatorId: string,
    manager: EntityManager,
  ) {
    const snapshot = await this.snapshot(leaseId, manager);
    const hasKeys = snapshot.holding === null || snapshot.holding > 0;
    if (!hasKeys && snapshot.balance === 0) {
      if (returnedCount || refundAmount)
        throw new BadRequestException('没有待退还的钥匙或押金');
      return;
    }
    if (
      returnedCount === undefined ||
      (snapshot.balance > 0 && refundAmount === undefined)
    )
      throw new ManualSettlementRequiredException(
        '请填写实际退还钥匙数量和本次退还的钥匙押金，未退填 0',
      );
    const amount = refundAmount ?? 0;
    this.assertReturn(
      returnedCount,
      amount,
      snapshot.holding,
      snapshot.balance,
      true,
    );
    await this.allocateDeposit(
      leaseId,
      subMoney(snapshot.balance, amount),
      DepositTransactionType.DEDUCT,
      operatorId,
      manager,
      { checkoutId, note: '退租确认不退的钥匙押金' },
    );
    if (returnedCount > 0 || amount > 0)
      await manager.getRepository(KeyRecord).save({
        leaseId,
        action: KeyRecordAction.RETURN,
        quantity: returnedCount,
        amount,
        checkoutId,
        operatorId,
        note: '退租结算退还钥匙及押金',
      });
  }

  /** 作废退租时保留原记录并标记撤销，同时兼容旧批次数量的恢复。 */
  async reverseCheckout(checkoutId: string, manager: EntityManager) {
    await manager
      .getRepository(KeyRecord)
      .update({ checkoutId }, { reversedAt: new Date() });
    const repo = manager.getRepository(KeyMovement);
    const movements = await repo.findBy({ checkoutId });
    for (const movement of movements) {
      await manager
        .getRepository(KeyIssue)
        .decrement({ id: movement.issueId }, 'returned', movement.returned);
      await manager
        .getRepository(KeyIssue)
        .decrement({ id: movement.issueId }, 'lost', movement.lost);
      await repo.save({
        issueId: movement.issueId,
        returned: -movement.returned,
        lost: -movement.lost,
        checkoutId: null,
        billId: null,
        note: `退租作废 ${checkoutId}`,
      });
    }
  }

  /** 同一操作重复提交只重放原结果，修改数量或金额必须发起新操作。 */
  private async replay(
    leaseId: string,
    action: KeyRecordAction,
    input: KeyActionInput,
    manager: EntityManager,
  ) {
    const record = await manager
      .getRepository(KeyRecord)
      .findOneBy({ id: input.requestId });
    if (!record) return null;
    if (
      record.checkoutId ||
      record.reversedAt ||
      record.leaseId !== leaseId ||
      record.action !== action ||
      record.quantity !== input.quantity ||
      record.amount !== input.amount
    )
      throw new BadRequestException('该操作已登记，请刷新记录后重新操作');
    return record;
  }

  private assertReturn(
    quantity: number,
    amount: number,
    holding: number | null,
    balance: number,
    closing = false,
  ) {
    if (
      (!closing && quantity === 0 && amount === 0) ||
      (holding !== null && quantity > holding)
    )
      throw new BadRequestException(
        '退还数量不能超过未退回数量，数量和金额不能同时为 0',
      );
    if (amount > balance)
      throw new BadRequestException('退还押金不能超过未退押金余额');
  }

  /** 押金资金依旧使用原台账，分配过程与业务动作在同一事务提交。 */
  private async allocateDeposit(
    leaseId: string,
    amount: number,
    type: DepositTransactionType,
    operatorId: string,
    manager: EntityManager,
    options: { method?: PaymentMethod; checkoutId?: string; note: string },
  ) {
    let remaining = amount;
    const deposits = await this.deposits.findByLeaseId(leaseId, manager);
    for (const deposit of deposits) {
      if (deposit.type !== DepositType.KEY || remaining === 0) continue;
      const share = Math.min(remaining, Math.max(0, depositAvailable(deposit)));
      if (share <= 0) continue;
      await this.deposits.recordTransaction(
        { depositId: deposit.id, type, amount: share, operatorId, ...options },
        manager,
      );
      remaining = subMoney(remaining, share);
    }
    if (remaining > 0) throw new BadRequestException('钥匙押金余额不足');
  }
}

/** 从原始流水构造展示历史，保留旧记录，避免把历史补录当成新收款。 */
function summarizeKeys(
  records: KeyRecord[],
  issues: KeyIssue[],
  movements: KeyMovement[],
  deposits: Array<{
    id: string;
    amount: number;
    paidAmount: number;
    deductedAmount: number;
    refundedAmount: number;
  }>,
) {
  const active = records.filter((record) => !record.reversedAt);
  const tracked = new Set([
    ...issues.map((issue) => issue.depositId),
    ...records.flatMap((record) =>
      record.depositId ? [record.depositId] : [],
    ),
  ]);
  const unknown = deposits.some(
    (deposit) => !tracked.has(deposit.id) && deposit.amount > 0,
  );
  const holding = unknown
    ? null
    : issues.reduce(
        (sum, issue) => sum + issue.quantity - issue.returned - issue.lost,
        0,
      ) +
      active.reduce(
        (sum, record) =>
          sum +
          (record.action === KeyRecordAction.ISSUE
            ? record.quantity
            : -record.quantity),
        0,
      );
  const history: KeyRecordViewDto[] = records.map((record) => ({
    id: record.id,
    action: record.action,
    depositId: record.depositId,
    quantity: record.quantity,
    amount: record.amount,
    method: record.method,
    note: record.note,
    createdAt: record.createdAt,
    reversed: Boolean(record.reversedAt),
  }));
  for (const issue of issues)
    history.push({
      id: issue.id,
      action: 'HISTORY',
      depositId: issue.depositId,
      quantity: issue.quantity,
      amount: mulMoney(issue.unitPrice, issue.quantity),
      method: null,
      note: '历史钥匙发放或补登记',
      createdAt: issue.createdAt,
      reversed: false,
    });
  for (const movement of movements) {
    const issue = issues.find((item) => item.id === movement.issueId)!;
    history.push({
      id: movement.id,
      action: movement.returned !== 0 ? KeyRecordAction.RETURN : 'HISTORY',
      depositId: issue.depositId,
      quantity: movement.returned || movement.lost,
      amount: mulMoney(issue.unitPrice, movement.returned || movement.lost),
      method: null,
      note: movement.note ?? (movement.lost ? '历史遗失处置' : '历史退还'),
      createdAt: movement.createdAt,
      reversed: false,
    });
  }
  history.sort(
    (left, right) =>
      right.createdAt.getTime() - left.createdAt.getTime() ||
      right.id.localeCompare(left.id),
  );
  return {
    records: history,
    holding,
    balance: addMoney(...deposits.map(depositAvailable)),
  };
}
