import { BillSource } from '../entities/bill.entity';
import { BillCategory } from '../entities/bill-item.entity';
import { billDisplayNameOf, depositItemNameOf } from './bill-name';

describe('billDisplayNameOf', () => {
  it('周期账单命名为「公寓名 房号 · YYYY-MM 账期」', () => {
    expect(
      billDisplayNameOf({
        source: BillSource.PERIODIC,
        billingDate: new Date('2026-09-05'),
        apartmentName: '阳光公寓',
        roomNo: '302',
      }),
    ).toBe('阳光公寓 302 · 2026-09 账期');
  });

  it('周期账单跨月周期显示月份区间（取费用覆盖区间）', () => {
    expect(
      billDisplayNameOf({
        source: BillSource.PERIODIC,
        billingDate: new Date('2026-09-01'),
        periodStart: new Date('2026-09-01'),
        periodEnd: new Date('2026-11-30'),
        apartmentName: '阳光公寓',
        roomNo: '302',
      }),
    ).toBe('阳光公寓 302 · 2026-09~2026-11 账期');
  });

  it('周期账单缺失公寓名或房间号时退化为纯核心名', () => {
    expect(
      billDisplayNameOf({
        source: BillSource.PERIODIC,
        billingDate: new Date('2026-09-05'),
      }),
    ).toBe('2026-09 账期');
    expect(
      billDisplayNameOf({
        source: BillSource.PERIODIC,
        billingDate: new Date('2026-09-05'),
        apartmentName: '阳光公寓',
      }),
    ).toBe('2026-09 账期');
  });

  it('退租结算命名为「公寓名 房号 · 退租结算」', () => {
    expect(
      billDisplayNameOf({
        source: BillSource.SETTLEMENT,
        billingDate: new Date('2026-09-20'),
        apartmentName: '阳光公寓',
        roomNo: '302',
      }),
    ).toBe('阳光公寓 302 · 退租结算');
  });

  it('押金账单取押金条目名，缺失回退「押金」', () => {
    expect(
      billDisplayNameOf({
        source: BillSource.DEPOSIT,
        billingDate: new Date('2026-09-01'),
        apartmentName: '阳光公寓',
        roomNo: '302',
        depositItemName: '房间押金',
      }),
    ).toBe('阳光公寓 302 · 房间押金');
    expect(
      billDisplayNameOf({
        source: BillSource.DEPOSIT,
        billingDate: new Date('2026-09-01'),
        apartmentName: '阳光公寓',
        roomNo: '302',
      }),
    ).toBe('阳光公寓 302 · 押金');
  });

  it('首期账单命名为「公寓名 房号 · 首期账单」', () => {
    expect(
      billDisplayNameOf({
        source: BillSource.INITIAL,
        billingDate: new Date('2026-09-01'),
        apartmentName: '阳光公寓',
        roomNo: '302',
      }),
    ).toBe('阳光公寓 302 · 首期账单');
  });

  it('外部导入账单命名为「公寓名 房号 · 外部导入账单」', () => {
    expect(
      billDisplayNameOf({
        source: BillSource.HISTORY,
        billingDate: new Date('2026-09-01'),
        apartmentName: '阳光公寓',
        roomNo: '302',
      }),
    ).toBe('阳光公寓 302 · 外部导入账单');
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
