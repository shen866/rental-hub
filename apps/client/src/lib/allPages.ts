/** 单次全量读取最多翻 200 页（每页 100 条），异常总数或游标不会无限请求。 */
const maxPages = 200;

/** 按后端分页总数读取同一查询下的所有记录。 */
export async function allPages<T>(
  read: (
    page: number,
    pageSize: number,
  ) => Promise<{ data: { items: T[]; total: number } }>,
) {
  const pageSize = 100;
  const items: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const { data } = await read(page, pageSize);
    items.push(...data.items);
    if (data.items.length === 0 || page * pageSize >= data.total) return items;
  }
  throw new Error('分页数据超过可读取上限，请缩小筛选范围后重试');
}
