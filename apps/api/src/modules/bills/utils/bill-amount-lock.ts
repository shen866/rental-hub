import { BadRequestException } from '@nestjs/common';
import { Bill, BillStatus } from '../entities/bill.entity';

/** 首次结清和独立调整单均不得覆盖金额。 */
export const isBillAmountLocked = (
  bill: Pick<
    Bill,
    'status' | 'amountLockedAt' | 'adjustmentType' | 'statementId'
  >,
) =>
  Boolean(
    bill.statementId ||
    bill.amountLockedAt ||
    bill.adjustmentType ||
    bill.status === BillStatus.PAID,
  );

export const assertBillAmountEditable = (
  bill: Pick<
    Bill,
    'status' | 'amountLockedAt' | 'adjustmentType' | 'statementId'
  >,
) => {
  if (isBillAmountLocked(bill))
    throw new BadRequestException(
      '已出账费用金额已锁定，请通过关联差额调整单处理',
    );
};
