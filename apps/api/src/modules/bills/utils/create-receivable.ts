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
  return manager.getRepository(Bill).save(
    manager.getRepository(Bill).create({
      ...header,
      ...fee,
      statementId: confirmed ? header.statementId : null,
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
}
