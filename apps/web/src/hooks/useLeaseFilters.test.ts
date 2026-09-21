import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useLeaseFilters } from './useLeaseFilters';
import { makeLease } from '../test/factories';

function makeRoom(apartmentId: string, roomId = `room-${apartmentId}`) {
  return {
    id: roomId,
    roomNo: '101',
    apartmentId,
    status: 'OCCUPIED',
    apartment: { id: apartmentId, name: `公寓-${apartmentId}` },
  } as Parameters<typeof makeLease>[0]['room'];
}

const leases = [
  makeLease({ id: 'lease-1', status: 'ACTIVE' }),
  makeLease({ id: 'lease-2', status: 'ACTIVE', room: makeRoom('apt-2') }),
  makeLease({ id: 'lease-3', status: 'DRAFT' }),
];

describe('useLeaseFilters', () => {
  it('不选公寓时默认分段（生效中）包含全部 ACTIVE 租约', () => {
    const { result } = renderHook(() => useLeaseFilters(leases));
    expect(result.current.filtered.map((l) => l.id)).toEqual([
      'lease-1',
      'lease-2',
    ]);
  });

  it('按公寓过滤后仅保留该公寓的租约', () => {
    const { result } = renderHook(() => useLeaseFilters(leases));
    act(() => result.current.setApartmentId('apt-2'));
    expect(result.current.filtered.map((l) => l.id)).toEqual(['lease-2']);
  });

  it('分段计数基于所选公寓范围', () => {
    const { result } = renderHook(() => useLeaseFilters(leases));
    act(() => result.current.setApartmentId('apt-1'));
    expect(result.current.counts.ACTIVE).toBe(1);
    expect(result.current.counts.DRAFT).toBe(1);
    act(() => result.current.setApartmentId('apt-2'));
    expect(result.current.counts.ACTIVE).toBe(1);
    expect(result.current.counts.DRAFT).toBe(0);
  });

  it('切换公寓时重置页码', () => {
    const { result } = renderHook(() => useLeaseFilters(leases));
    act(() => result.current.setPage(3));
    act(() => result.current.setApartmentId('apt-1'));
    expect(result.current.page).toBe(1);
  });

  it('清除公寓过滤后恢复全部租约', () => {
    const { result } = renderHook(() => useLeaseFilters(leases));
    act(() => result.current.setApartmentId('apt-2'));
    act(() => result.current.setApartmentId(undefined));
    expect(result.current.filtered.map((l) => l.id)).toEqual([
      'lease-1',
      'lease-2',
    ]);
  });
});
