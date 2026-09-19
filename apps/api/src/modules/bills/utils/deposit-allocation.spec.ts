import { BillCategory } from '../entities/bill-item.entity';
import { allocateDepositShares } from './deposit-allocation';

const item = (
  id: string,
  category: BillCategory,
  amount: number,
): { id: string; category: BillCategory; amount: number } => ({
  id,
  category,
  amount,
});

describe('allocateDepositShares', () => {
  it('无非押金条目时全部实收计入押金条目（存量独立押金账单口径）', () => {
    const shares = allocateDepositShares(
      [item('i1', BillCategory.DEPOSIT, 1000)],
      600,
    );
    expect(shares.get('i1')).toBe(600);
  });

  it('实收先覆盖非押金条目，余额按条目顺序填充押金', () => {
    const shares = allocateDepositShares(
      [
        item('rent', BillCategory.RENT, 3000),
        item('room', BillCategory.DEPOSIT, 1000),
        item('key', BillCategory.DEPOSIT, 200),
      ],
      3600,
    );
    expect(shares.get('room')).toBe(600);
    expect(shares.get('key')).toBe(0);
  });

  it('押金池超过条目金额时以条目金额封顶', () => {
    const shares = allocateDepositShares(
      [
        item('room', BillCategory.DEPOSIT, 1000),
        item('key', BillCategory.DEPOSIT, 200),
      ],
      1500,
    );
    expect(shares.get('room')).toBe(1000);
    expect(shares.get('key')).toBe(200);
  });

  it('无押金条目时返回空分摊', () => {
    const shares = allocateDepositShares(
      [item('rent', BillCategory.RENT, 1000)],
      1000,
    );
    expect(shares.size).toBe(0);
  });

  it('净收为负（冲正后）时押金分摊归零', () => {
    const shares = allocateDepositShares(
      [item('room', BillCategory.DEPOSIT, 1000)],
      -100,
    );
    expect(shares.get('room')).toBe(0);
  });
});
