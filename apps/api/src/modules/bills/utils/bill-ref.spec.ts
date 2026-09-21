import {
  BILL_REF_PREFIX,
  billRefMonthOf,
  formatBillRef,
  nextBillRef,
} from './bill-ref';

describe('formatBillRef', () => {
  it('按月份段与序号格式化（不足位补零）', () => {
    expect(formatBillRef('202609', 1)).toBe('ZD2026090001');
    expect(formatBillRef('202609', 1234)).toBe('ZD2026091234');
  });
});

describe('billRefMonthOf', () => {
  it('解析本系统编号的月份段', () => {
    expect(billRefMonthOf('ZD2026090001')).toBe('202609');
  });

  it('非本系统形态的外部编号返回 null', () => {
    expect(billRefMonthOf('EXT-2026-001')).toBeNull();
    expect(billRefMonthOf('ZD2026')).toBeNull();
  });
});

describe('nextBillRef', () => {
  it('同月内取最小空缺序号', () => {
    expect(nextBillRef([], '202609')).toBe('ZD2026090001');
    expect(nextBillRef(['ZD2026090001', 'ZD2026090002'], '202609')).toBe(
      'ZD2026090003',
    );
  });

  it('月中空缺优先复用（软删后编号可回收）', () => {
    expect(nextBillRef(['ZD2026090001', 'ZD2026090003'], '202609')).toBe(
      'ZD2026090002',
    );
  });

  it('不同月份的编号不参与同月序号占用', () => {
    expect(nextBillRef(['ZD2026080001', 'ZD2026100002'], '202609')).toBe(
      'ZD2026090001',
    );
  });

  it('忽略外部形态编号，前缀常量为 ZD', () => {
    expect(nextBillRef(['EXT-1', 'ZD202609X'], '202609')).toBe('ZD2026090001');
    expect(BILL_REF_PREFIX).toBe('ZD');
  });
});
