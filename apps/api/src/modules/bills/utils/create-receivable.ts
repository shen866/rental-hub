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
    leaseId: string;
    source: BillSource;
    billingDate: Date;
    billingCycleStart: Date;
    dueDate: Date | null;
  },
  draft: Partial<ReceivableDraft>,
) {
  const { amount = 0, ...fee } = draft;
  const confirmed =
    !fee.confirmation || fee.confirmation === AmountConfirmation.CONFIRMED;
  return manager.getRepository(Bill).save(
    manager.getRepository(Bill).create({
      ...header,
      ...fee,
      ref: await allocateBillRef(manager, header.billingDate),
      periodStart: fee.periodStart ?? header.billingCycleStart,
      periodEnd: fee.periodEnd ?? header.billingCycleStart,
      totalAmount: amount,
      confirmedAmount: confirmed ? amount : 0,
      paidAmount: 0,
      status: !confirmed
        ? BillStatus.PENDING
        : amount === 0
          ? BillStatus.PAID
          : BillStatus.UNPAID,
    }),
  );
}
