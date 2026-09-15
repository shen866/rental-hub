import type { HistoryParseResult } from '../types/history-row.type';

const SHEETS = {
  leases: '租约台账',
  bills: '历史账单',
  readings: '抄表记录',
} as const;

/** 内部行集合键 → 业务工作表名（组级错误定位与服务端覆盖层共用） */
export const IMPORT_SHEET_NAMES = SHEETS;

/** 将共享租约、房间、租客或来源编号的数据连接为同一提交单元，防止丢弃依赖行。 */
export function groupImportRows(
  data: HistoryParseResult,
  existingLinks: {
    apartmentName: string;
    leaseRef: string;
    roomNo: string;
    tenantId: string;
  }[] = [],
) {
  const entries = (Object.keys(SHEETS) as (keyof HistoryParseResult)[]).flatMap(
    (sheet) =>
      data[sheet].map(
        (row: HistoryParseResult[keyof HistoryParseResult][number]) => ({
          sheet,
          row,
          location: `${SHEETS[sheet]} 第${row.rowNumber}行`,
        }),
      ),
  );
  const parents = entries.map((_, index) => index);
  const root = (index: number): number => {
    while (parents[index] !== index) index = parents[index];
    return index;
  };
  const seen = new Map<string, number>();
  const links = new Map(
    existingLinks.map((link) => [
      JSON.stringify([link.apartmentName.toLowerCase(), link.leaseRef]),
      link,
    ]),
  );
  entries.forEach(({ row }, index) => {
    const apartment = row.apartmentName?.toLowerCase() ?? '';
    const existing = row.leaseRef
      ? links.get(JSON.stringify([apartment, row.leaseRef]))
      : undefined;
    const keys = [
      existing && JSON.stringify(['room', apartment, existing.roomNo]),
      existing && JSON.stringify(['tenantId', existing.tenantId]),
      row.leaseRef && JSON.stringify(['lease', apartment, row.leaseRef]),
      'roomNo' in row &&
        row.roomNo &&
        JSON.stringify(['room', apartment, row.roomNo]),
      'tenantRef' in row &&
        row.tenantRef &&
        JSON.stringify(['tenant', apartment, row.tenantRef]),
      'tenantPhone' in row &&
        row.tenantPhone &&
        JSON.stringify(['phone', row.tenantPhone]),
      'billRef' in row &&
        row.billRef &&
        JSON.stringify(['bill', apartment, row.billRef]),
    ];
    for (const key of keys) {
      if (!key) continue;
      const previous = seen.get(key);
      if (previous !== undefined) parents[root(index)] = root(previous);
      seen.set(key, index);
    }
  });
  // 缺少关联编号的行无法可靠确定依赖范围，同公寓数据保守地一起校验。
  entries.forEach(({ row }, index) => {
    if (row.apartmentName && (row.leaseRef || ('roomNo' in row && row.roomNo)))
      return;
    entries.forEach((entry, other) => {
      if (
        !row.apartmentName ||
        entry.row.apartmentName?.toLowerCase() ===
          row.apartmentName.toLowerCase()
      )
        parents[root(other)] = root(index);
    });
  });
  const groups = new Map<
    number,
    { data: HistoryParseResult; locations: string[] }
  >();
  entries.forEach(({ sheet, row, location }, index) => {
    const key = root(index);
    const group = groups.get(key) ?? {
      data: { leases: [], bills: [], readings: [] },
      locations: [],
    };
    group.data[sheet].push(row);
    group.locations.push(location);
    groups.set(key, group);
  });
  return [...groups.values()];
}
