import type { QueryWindow } from '../../common/utils/query-window';

/** 公寓名命中时保留整栋结果，其余公寓继续按原关键字检索。 */
export function apartmentWindow(window: QueryWindow, apartmentName: string) {
  return window.keyword &&
    apartmentName.toLowerCase().includes(window.keyword.toLowerCase())
    ? { ...window, keyword: undefined }
    : window;
}
type WindowResult<T> = { total: number; items: (T & { sortKey: string })[] };

/** 每栋只需前 limit+1 项，排序规则与 PostgreSQL 的 C 排序一致，失败的首页不生成下一页。 */
export function mergePage<T>(data: {
  coverage: {
    partial: boolean;
    scopeCount: number;
    failedApartmentIds: string[];
    businessDay: string;
  };
  success: {
    label: { apartmentId: string; apartmentName: string };
    result: WindowResult<T>;
  }[];
  limit: number;
  encode: (key: string) => string;
}) {
  const { coverage, limit, success, encode } = data;
  const candidates = success.flatMap(({ label, result }) =>
    result.items.map((item) => ({ ...item, ...label })),
  );
  candidates.sort((a, b) =>
    Buffer.compare(Buffer.from(a.sortKey), Buffer.from(b.sortKey)),
  );
  const items = candidates
    .slice(0, limit)
    .map(({ sortKey: _, ...item }) => item);
  const nextCursor =
    !coverage.partial && candidates.length > limit
      ? encode(candidates[limit - 1].sortKey)
      : undefined;
  return {
    ...coverage,
    items,
    nextCursor,
    total: success.reduce((n, s) => n + s.result.total, 0),
  };
}
