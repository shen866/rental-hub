import { randomUUID } from 'node:crypto';
import { EntityManager } from 'typeorm';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import {
  AmountConfirmation,
  ReceivableDraft,
} from '../entities/receivable.types';
import { allocateBillRef } from './bill-ref';

/** 将一项费用计算结果直接保存为可核销的账单。 */
export async function createReceivable(
  manager: EntityManager,
  header: {
    id?: string;
    statementId?: string;
    termsVersionId?: string | null;
    meterCycleMonths?: number;
    meterUnitPrice?: number;
    leaseId: string;
    source: BillSource;
    billingDate: Date;
    billingCycleStart: Date;
    dueDate: Date | null;
  },
  draft: Partial<ReceivableDraft>,
) {
  const { amount, ...fee } = draft;
  const confirmed =
    !fee.confirmation || fee.confirmation === AmountConfirmation.CONFIRMED;
  if (confirmed && amount == null) throw new Error('已确认账单缺少金额');
  const { statementId, ...terms } = header;
  const id = header.id ?? randomUUID();
  if (confirmed && statementId)
    await issueStatementItem(
      manager,
      id,
      header.leaseId,
      statementId,
      header.dueDate ?? header.billingCycleStart,
      amount!,
    );
  const bill = await manager.getRepository(Bill).save(
    manager.getRepository(Bill).create({
      ...terms,
      id,
      ...fee,
      ref: await allocateBillRef(manager, header.billingDate),
      periodStart: fee.periodStart ?? header.billingCycleStart,
      periodEnd: fee.periodEnd ?? header.billingCycleStart,
      totalAmount: confirmed ? amount : null,
      confirmedAmount: confirmed ? amount : null,
      paidAmount: 0,
      status: !confirmed
        ? BillStatus.PENDING
        : amount === 0
          ? BillStatus.PAID
          : BillStatus.UNPAID,
    }),
  );
  bill.statementId = confirmed ? (statementId ?? bill.id) : null;
  bill.issuedAmount = bill.totalAmount;
  return bill;
}

/** 在费用写入事务内指定整单；单项默认出账由数据库使用同一函数完成。 */
export async function issueStatementItem(
  manager: EntityManager,
  billId: string,
  leaseId: string,
  statementId: string,
  dueDate: Date,
  amount: number,
) {
  await manager.query('SELECT issue_statement_item($1,$2,$3,$4,$5)', [
    billId,
    leaseId,
    statementId,
    dueDate,
    amount,
  ]);
}
