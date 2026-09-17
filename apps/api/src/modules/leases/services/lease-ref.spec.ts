import { formatLeaseRef, leaseRefNumber, nextLeaseRef } from './lease-ref';

describe('leaseRefNumber', () => {
  it('解析 ZL 编号序号，外部编号返回 null', () => {
    expect(leaseRefNumber('ZL0001')).toBe(1);
    expect(leaseRefNumber('ZL12345')).toBe(12345);
    expect(leaseRefNumber('HT-2024-001')).toBeNull();
    expect(leaseRefNumber('ZL')).toBeNull();
  });
});

describe('formatLeaseRef', () => {
  it('序号不足位宽补零', () => {
    expect(formatLeaseRef(1)).toBe('ZL0001');
    expect(formatLeaseRef(12345)).toBe('ZL12345');
  });
});

describe('nextLeaseRef', () => {
  it('无占用时从 ZL0001 起', () => {
    expect(nextLeaseRef([])).toBe('ZL0001');
  });

  it('跳过已占用序号取最小空缺', () => {
    expect(nextLeaseRef(['ZL0001', 'ZL0003'])).toBe('ZL0002');
    expect(nextLeaseRef(['ZL0001', 'ZL0002'])).toBe('ZL0003');
  });

  it('外部非 ZL 编号不参与序号占用', () => {
    expect(nextLeaseRef(['HT-001', 'ZL0001'])).toBe('ZL0002');
  });
});
