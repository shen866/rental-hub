import { BillSource } from '../entities/bill.entity';
import { BillCategory } from '../entities/bill-item.entity';
import { billDisplayNameOf, depositItemNameOf } from './bill-name';

describe('billDisplayNameOf', () => {
  it('周期账单按出账日期月份命名「YYYY-MM 账期」', () => {
    expect(
      billDisplayNameOf({
        source: BillSource.PERIODIC,
        billingDate: new Date('2026-09-05'),
      }),
    ).toBe('2026-09 账期');
  });

  it('退租结算命名为「退租结算」（时点性账单无账期概念）', () => {
    expect(
      billDisplayNameOf({
        source: BillSource.SETTLEMENT,
        billingDate: new Date('2026-09-20'),
      }),
    ).toBe('退租结算');
  });

  it('押金账单取押金条目名，缺失回退「押金」', () => {
    expect(
      billDisplayNameOf(
        { source: BillSource.DEPOSIT, billingDate: new Date('2026-09-01') },
        '房间押金',
      ),
    ).toBe('房间押金');
    expect(
      billDisplayNameOf(
        { source: BillSource.DEPOSIT, billingDate: new Date('2026-09-01') },
        null,
      ),
    ).toBe('押金');
  });

  it('历史账单命名为「历史账单」', () => {
    expect(
      billDisplayNameOf({
        source: BillSource.HISTORY,
        billingDate: new Date('2026-09-01'),
      }),
    ).toBe('历史账单');
  });
});

describe('depositItemNameOf', () => {
  it('返回首个押金条目名', () => {
    expect(
      depositItemNameOf([
        { category: BillCategory.RENT, name: '月租金' },
        { category: BillCategory.DEPOSIT, name: '钥匙押金' },
      ]),
    ).toBe('钥匙押金');
  });

  it('无押金条目返回 null', () => {
    expect(
      depositItemNameOf([{ category: BillCategory.RENT, name: '月租金' }]),
    ).toBeNull();
    expect(depositItemNameOf([])).toBeNull();
  });
});
