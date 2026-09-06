import {
  calculateSettledRent,
  rentalMonthIndex,
  rentMonthStart,
} from './rent-calculator';

const base = {
  leaseStart: '2026-09-01',
  periodStart: '2026-09-01',
  cycleMonths: 1,
  periodAmount: 3000,
  terminateDate: '2026-09-10',
};

describe('统一租金计算', () => {
  it('月付提前退租仍收完整月，不按天折算', () => {
    expect(calculateSettledRent(base)).toBe(3000);
  });
  it.each([
    [120, 1200],
    [350, 3500],
  ])('独立日租 %s 元 × 十天 = %s 元，允许高于原月租', (dailyRent, expected) => {
    expect(
      calculateSettledRent({ ...base, dailyStart: '2026-09-01', dailyRent }),
    ).toBe(expected);
  });
  it('租期不足完整月仍按月租全额计费', () => {
    expect(
      calculateSettledRent({ ...base, terminateDate: base.leaseStart }),
    ).toBe(3000);
  });
  it('季付仅最后月转日租，前面两个月保留整月租金', () => {
    expect(
      calculateSettledRent({
        ...base,
        periodAmount: 9000,
        cycleMonths: 3,
        terminateDate: '2026-11-10',
        dailyStart: '2026-11-01',
        dailyRent: 120,
      }),
    ).toBe(7200);
  });
  it('季付按月结算，已入住两个月收两个月完整租金', () => {
    expect(
      calculateSettledRent({
        ...base,
        periodAmount: 9000,
        cycleMonths: 3,
        terminateDate: '2026-10-10',
      }),
    ).toBe(6000);
  });
  it('月底锚点经过二月后恢复三十一日，闰年按真实天数计算', () => {
    expect(rentMonthStart('2024-01-31', 1).format('YYYY-MM-DD')).toBe(
      '2024-02-29',
    );
    expect(rentMonthStart('2024-01-31', 2).format('YYYY-MM-DD')).toBe(
      '2024-03-31',
    );
    expect(rentalMonthIndex('2024-01-31', '2024-03-30')).toBe(1);
    expect(
      calculateSettledRent({
        ...base,
        leaseStart: '2024-01-31',
        periodStart: '2024-02-29',
        dailyStart: '2024-02-29',
        terminateDate: '2024-03-01',
        dailyRent: 120,
      }),
    ).toBe(240);
  });
  it('分配季付金额到月时不丢失分币尾差', () => {
    expect(
      calculateSettledRent({
        ...base,
        periodAmount: 1000,
        cycleMonths: 3,
        terminateDate: '2026-11-30',
      }),
    ).toBe(1000);
  });
});
