import { BillStatus } from '../entities/bill.entity';
import {
  collectibleAmount,
  recoverableAmount,
  refundAvailable,
} from './bill-amounts';

describe('bill money state views', () => {
  it('核销账单保留追缴余额', () => {
    const bill = {
      status: BillStatus.WRITTEN_OFF,
      totalAmount: 1000,
      confirmedAmount: 1000,
      paidAmount: 300,
    };
    expect(collectibleAmount(bill)).toBe(0);
    expect(recoverableAmount(bill)).toBe(700);
  });

  it('待抄表账单只开放已确认金额', () => {
    expect(
      collectibleAmount({
        status: BillStatus.PENDING,
        totalAmount: 1200,
        confirmedAmount: 800,
        paidAmount: 100,
      }),
    ).toBe(700);
  });

  it('负额结算单只有待退付，不产生可收金额', () => {
    const bill = {
      status: BillStatus.UNPAID,
      totalAmount: -500,
      confirmedAmount: -500,
      paidAmount: 0,
    };
    expect(collectibleAmount(bill)).toBe(0);
    expect(refundAvailable(bill)).toBe(500);
  });

  it('已结清和作废账单没有可收余额', () => {
    for (const status of [BillStatus.PAID, BillStatus.VOID]) {
      expect(
        collectibleAmount({
          status,
          totalAmount: 100,
          confirmedAmount: 100,
          paidAmount: 0,
        }),
      ).toBe(0);
    }
  });
});
