import {
  workspaceControllerSummary,
  type ApartmentGroupDto,
} from '@rental-hub/api-client';
import { useQuery } from '@tanstack/react-query';

/** 组合基准只显示授权房量。账号公寓选项中的 rooms 表示额度。 */
export function usePortfolio() {
  const query = useQuery({
    queryKey: ['operating', 'portfolio'],
    queryFn: async ({ signal }) =>
      (await workspaceControllerSummary({ type: 'ALL' }, { signal })).data,
  });
  const data = query.data;
  /** 未授权或读取失败的楼栋不贡献房量，避免把不可见解释为零。 */
  function summary(group?: ApartmentGroupDto) {
    if (!data) return '房量待核对';
    const ids = group && new Set(group.apartments.map((a) => a.apartmentId));
    const cards = data.apartments.filter(
      (a) => (!ids || ids.has(a.apartmentId)) && a.rooms != null,
    );
    const n = group?.apartmentCount ?? data.scopeCount;
    const rooms = cards.reduce((sum, a) => sum + a.rooms, 0);
    return (
      n +
      ' 栋 · ' +
      (n && !cards.length
        ? '房量不可见'
        : rooms + ' 间' + (cards.length < n ? '（仅可见）' : ''))
    );
  }
  return { summary, total: summary(), cards: data?.apartments };
}
