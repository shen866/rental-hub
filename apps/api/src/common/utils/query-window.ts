import type { EntityManager } from 'typeorm';

export interface QueryWindow {
  after: string;
  take: number;
  keyword?: string;
}

/** 只允许领域内部拼入固定 SQL。统计覆盖所有匹配项，游标仅作用于本页，跨公寓归并使用相同 UTF-8 字节序。 */
export async function queryWindow<Item, Totals extends object>(
  manager: EntityManager,
  window: QueryWindow,
  source: string,
  params: unknown[],
  aggregates: string,
) {
  const [result] = await manager.query<
    (Totals & { total: number; items: (Item & { sortKey: string })[] })[]
  >(
    `
    WITH matched AS MATERIALIZED (${source}), page AS (
      SELECT * FROM matched WHERE "sortKey" COLLATE "C" > $${params.length + 1}
      ORDER BY "sortKey" COLLATE "C" LIMIT $${params.length + 2})
    SELECT count(*)::int AS total, ${aggregates},
      COALESCE((SELECT jsonb_agg(page ORDER BY "sortKey" COLLATE "C") FROM page),'[]'::jsonb) AS items
    FROM matched`,
    [...params, window.after, window.take],
  );
  return result;
}
