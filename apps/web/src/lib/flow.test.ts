import { flowAmountTone, isReversibleFlow, joinSubject } from './flow';

describe('isReversibleFlow', () => {
  it('正向且未冲正的流水可冲正', () => {
    expect(isReversibleFlow({ amount: 500 })).toBe(true);
    expect(
      isReversibleFlow({ amount: 500, reversalOfId: null, reversedAt: null }),
    ).toBe(true);
  });

  it('退付与红冲等负向流水不可冲正', () => {
    expect(isReversibleFlow({ amount: -500 })).toBe(false);
    expect(isReversibleFlow({ amount: 0 })).toBe(false);
  });

  it('红冲流水与被冲正的原流水都不可再冲正', () => {
    expect(isReversibleFlow({ amount: -500, reversalOfId: 'pay-1' })).toBe(
      false,
    );
    expect(isReversibleFlow({ amount: 500, reversedAt: '2026-01-02' })).toBe(
      false,
    );
  });
});

describe('flowAmountTone', () => {
  it('正向沿用方向色：收款绿 / 付款红', () => {
    expect(flowAmountTone(500, 'green')).toBe('green');
    expect(flowAmountTone(500, 'red')).toBe('red');
  });

  it('负向（退付/红冲）一律红色', () => {
    expect(flowAmountTone(-500, 'green')).toBe('red');
    expect(flowAmountTone(-500, 'red')).toBe('red');
  });
});

describe('joinSubject', () => {
  it('用 · 拼接非空片段', () => {
    expect(joinSubject('回退', '101', '张三')).toBe('101 · 张三');
  });

  it('跳过空片段', () => {
    expect(joinSubject('回退', '101', null, undefined, '')).toBe('101');
  });

  it('全为空时回退', () => {
    expect(joinSubject('账单 abcdefgh', null, undefined)).toBe('账单 abcdefgh');
  });
});
