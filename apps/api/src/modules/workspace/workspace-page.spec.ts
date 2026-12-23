import { apartmentWindow, mergePage } from './workspace-page';

describe('工作台跨公寓分页', () => {
  const page = {
    coverage: {
      partial: false,
      scopeCount: 2,
      failedApartmentIds: [],
      businessDay: '2026-01-01',
    },
    success: ['B', 'A'].map((apartmentId) => ({
      label: { apartmentId, apartmentName: apartmentId + '栋' },
      result: {
        total: 3,
        items: ['1', '2'].map((id) => ({ id, sortKey: id + apartmentId })),
      },
    })),
    limit: 2,
    encode: (key: string) => 'cursor-' + key,
  };
  it('按跨栋顺序截取，并用最后一条可见记录生成游标', () => {
    expect(mergePage(page)).toEqual({
      ...page.coverage,
      total: 6,
      nextCursor: 'cursor-1B',
      items: [
        { id: '1', apartmentId: 'A', apartmentName: 'A栋' },
        { id: '1', apartmentId: 'B', apartmentName: 'B栋' },
      ],
    });
  });
  it('部分公寓失败时保留成功结果并停止翻页', () => {
    const result = mergePage({
      ...page,
      limit: 1,
      success: page.success.slice(1),
      coverage: { ...page.coverage, partial: true, failedApartmentIds: ['B'] },
    });
    expect(result).toMatchObject({
      total: 3,
      partial: true,
      failedApartmentIds: ['B'],
    });
    expect(result.nextCursor).toBeUndefined();
  });
  it('仅对名称匹配的公寓移除关键词，保留原分页条件', () => {
    const window = { keyword: 'a栋', take: 3, after: '1B' };
    expect(apartmentWindow(window, 'A栋')).toEqual({
      ...window,
      keyword: undefined,
    });
    expect(apartmentWindow(window, 'B栋')).toEqual({
      keyword: 'a栋',
      take: 3,
      after: '1B',
    });
  });
});
