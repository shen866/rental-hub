import { requestRecordId } from '../../../shared/database/request-record';
import {
  recordKeyHandover,
  linkKeyBill,
  reverseKeyHandover,
} from '../../leases';
import { Lease } from '../../leases/entities/lease.entity';
import type { ImportHandover } from '../../leases/entities/import-handover';
import { ManualSettlementRequiredException } from '../../../shared/manual-settlement-required.exception';
import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  addMoney,
  depositAvailable,
  subMoney,
} from '../../../common/utils/money.util';
import { Deposit, DepositType } from '../entities/deposit.entity';
import { DepositTransactionType } from '../entities/deposit-transaction.entity';
import {
  KeyRecord,
  KeyRecordAction,
} from '../../leases/entities/key-record.entity';
import { KeyRecordViewDto } from '../dto/key-record-view.dto';
import { PaymentMethod } from '../../../shared/payment-method.enum';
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

  /** 汇总实际余额和数量，迁入押金缺少钥匙数量时显示未知。 */
  async snapshot(leaseId: string, manager: EntityManager) {
    const records = await manager
      .getRepository(KeyRecord)
      .find({ where: { leaseId }, order: { createdAt: 'DESC', id: 'DESC' } });
    const deposits = await this.deposits.findByLeaseId(leaseId, manager);
    const lease = await manager.findOne(Lease, {
      where: { id: leaseId },
      select: { id: true, importHandover: true },
    });
    return summarizeKeys(
      records,
      deposits.filter((deposit) => deposit.type === DepositType.KEY),
      lease?.importHandover,
    );
  }

  /** 发放时记录数量和手填押金，零押金也保留发放记录。 */
  async issue(
    leaseId: string,
    input: KeyActionInput,
    operatorId: string,
    manager: EntityManager,
  ) {
    const recordId = await requestRecordId(
      manager,
      'key_records',
      input.requestId,
    );
    const replay = await this.replay(
      recordId,
      leaseId,
      KeyRecordAction.ISSUE,
      input,
      manager,
    );
    if (replay) return replay;
    if (input.amount > 0 && !input.method)
      throw new BadRequestException('请填写钥匙押金收付款方式');
    const deposit =
      input.amount > 0
        ? await this.deposits.create(
            { leaseId, type: DepositType.KEY, amount: input.amount },
            manager,
          )
        : null;
    return recordKeyHandover(manager, {
      id: recordId,
      leaseId,
      action: KeyRecordAction.ISSUE,
      quantity: input.quantity,
      amount: input.amount,
      method: input.amount > 0 ? input.method! : null,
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
    const recordId = await requestRecordId(
      manager,
      'key_records',
      input.requestId,
    );
    const replay = await this.replay(
      recordId,
      leaseId,
      KeyRecordAction.RETURN,
      input,
      manager,
    );
    if (replay) return replay;
    if (input.amount > 0 && !input.method)
      throw new BadRequestException('请填写钥匙押金收付款方式');
    const snapshot = await this.snapshot(leaseId, manager);
    this.assertReturn(
      input.quantity,
      input.amount,
      snapshot.holding,
      snapshot.balance,
    );
    const record = await recordKeyHandover(manager, {
      id: recordId,
      leaseId,
      action: KeyRecordAction.RETURN,
      quantity: input.quantity,
      amount: input.amount,
      method: input.amount > 0 ? input.method! : null,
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
        method: input.method,
        note: `退还钥匙 ${input.quantity} 把（记录 ${record.id}）`,
      },
    );
    return record;
  }

  /** 给实际收退款记录关联账单，零金额动作不创建现金流水。 */
  linkBill(id: string, billId: string, manager: EntityManager) {
    return linkKeyBill(manager, id, billId);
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
      await recordKeyHandover(manager, {
        leaseId,
        action: KeyRecordAction.RETURN,
        quantity: returnedCount,
        amount,
        checkoutId,
        operatorId,
        note: '退租结算退还钥匙及押金',
      });
  }

  /** 作废退租时标记对应的钥匙退还记录已撤销。 */
  async reverseCheckout(checkoutId: string, manager: EntityManager) {
    await reverseKeyHandover(manager, checkoutId);
  }

  /** 同一操作重复提交只重放原结果，修改数量或金额必须发起新操作。 */
  private async replay(
    recordId: string,
    leaseId: string,
    action: KeyRecordAction,
    input: KeyActionInput,
    manager: EntityManager,
  ) {
    const record = await manager
      .getRepository(KeyRecord)
      .findOneBy({ id: recordId });
    if (!record) return null;
    if (
      record.checkoutId ||
      record.reversedAt ||
      record.leaseId !== leaseId ||
      record.action !== action ||
      record.quantity !== input.quantity ||
      record.amount !== input.amount ||
      (input.amount > 0 &&
        input.method !== undefined &&
        record.method !== input.method)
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

/** 期初应持额扣除已退、已扣；实际余额另按实收额计算。 */
export function keyDepositBalances(
  deposits: Pick<
    Deposit,
    'amount' | 'paidAmount' | 'refundedAmount' | 'deductedAmount'
  >[],
) {
  return {
    outstandingDepositAmount: addMoney(
      ...deposits.map((d) =>
        subMoney(subMoney(d.amount, d.refundedAmount), d.deductedAmount),
      ),
    ),
    balance: addMoney(...deposits.map(depositAvailable)),
  };
}

/** 根据有效钥匙记录和押金台账汇总数量与余额。 */
export function summarizeKeys(
  records: KeyRecord[],
  deposits: Array<{
    id: string;
    amount: number;
    paidAmount: number;
    deductedAmount: number;
    refundedAmount: number;
  }>,
  opening?: ImportHandover | null,
) {
  const active = records.filter((record) => !record.reversedAt);
  const tracked = new Set(records.map((record) => record.depositId));
  if (opening?.openingKeyDepositId) tracked.add(opening.openingKeyDepositId);
  const unknown =
    opening?.openingKeyHolding === null ||
    deposits.some((deposit) => !tracked.has(deposit.id) && deposit.amount > 0);
  const holding = unknown
    ? null
    : active.reduce(
        (sum, record) =>
          sum +
          (record.action === KeyRecordAction.ISSUE
            ? record.quantity
            : -record.quantity),
        opening?.openingKeyHolding ?? 0,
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
  return {
    records: history,
    holding,
    ...keyDepositBalances(deposits),
  };
}
