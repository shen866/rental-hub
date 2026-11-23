import { Bill, BillAdjustmentType } from '../../bills/entities/bill.entity';
import { rentBillAmount } from './rent-bill-amount';

describe('rentBillAmount', () => {
  it('退租只折算一次原单及其多层差额总额，不把其他账期或结算单加入', () => {
    const original = { id: 'rent', totalAmount: 1000 } as Bill;
    const bills = [
      original,
      {
        id: 'supplement',
        adjustsBillId: 'rent',
        adjustmentType: BillAdjustmentType.SUPPLEMENT,
        totalAmount: 200,
      },
      {
        id: 'credit',
        adjustsBillId: 'rent',
        adjustmentType: BillAdjustmentType.REDUCTION,
        totalAmount: -150,
      },
      {
        id: 'nested-credit',
        adjustsBillId: 'supplement',
        adjustmentType: BillAdjustmentType.REFUND,
        totalAmount: -25,
      },
      { id: 'other-period', totalAmount: 1000 },
      {
        id: 'checkout',
        adjustsBillId: 'rent',
        adjustmentCheckoutId: 'checkout',
        totalAmount: -500,
      },
    ] as Bill[];
    expect(rentBillAmount(original, bills)).toBe(1025);
  });
});
