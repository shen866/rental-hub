import { BILL_REF_PREFIX, formatBillRef, nextBillRef } from './bill-ref';

describe('formatBillRef', () => {
  it('按月份段与序号格式化（不足位补零）', () => {
    expect(formatBillRef('202609', 1)).toBe('ZD2026090001');
    expect(formatBillRef('202609', 1234)).toBe('ZD2026091234');
  });
});

describe('nextBillRef', () => {
  it('同月内取最小空缺序号', () => {
    expect(nextBillRef([], '202609')).toBe('ZD2026090001');
    expect(nextBillRef(['ZD2026090001', 'ZD2026090002'], '202609')).toBe(
      'ZD2026090003',
    );
  });

  it('优先复用同月序号中的空缺', () => {
    expect(nextBillRef(['ZD2026090001', 'ZD2026090003'], '202609')).toBe(
      'ZD2026090002',
    );
  });

  it('每个编号只占用其出账月份的序号', () => {
    const used = ['ZD2026080001', 'ZD2026100002'];
    expect(nextBillRef(used, '202608')).toBe('ZD2026080002');
    expect(nextBillRef(used, '202609')).toBe('ZD2026090001');
    expect(nextBillRef(used, '202610')).toBe('ZD2026100001');
  });

  it('忽略外部和残缺编号，使用 ZD 前缀', () => {
    const used = ['EXT-1', 'ZD202609X', 'EXT-2026-001', 'ZD2026'];
    expect(nextBillRef(used, '202609')).toBe('ZD2026090001');
    expect(BILL_REF_PREFIX).toBe('ZD');
  });
});
