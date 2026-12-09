import { APARTMENT_IMPORT_COLUMNS } from '../apartment-import-columns';
import { IMPORT_COLUMNS, legacyLeaseColumns } from '../history-columns';
import {
  LEGACY_ROOMS_SHEET_NAME,
  ROOM_IMPORT_COLUMNS,
  OPENING_BILL_IMPORT_COLUMNS,
} from '../types/operation-import-row.type';
import { migrationSheets } from '../migration-sheets';
const apartmentCode = {
  field: 'apartmentCode',
  header: '公寓编号',
  required: false,
};
const aliases: Record<string, string[]> = {
  房间号: ['房号', '房间编号', '出租房号'],
  公寓名称: ['公寓名', '项目名称'],
  公寓地址: ['物业地址'],
  房东姓名: ['业主姓名', '房东', '业主'],
  房东手机号: ['业主电话', '房东电话'],
  合同开始日期: ['拿房起始日', '拿房日期'],
  合同结束日期: ['拿房到期日'],
  整租租金: ['拿房租金'],
  租客姓名: ['租户姓名', '承租人', '租客', '租户'],
  租客手机号: ['承租人电话', '租户电话', '租客电话'],
  租约开始日期: ['起租日', '租赁起始日', '租赁开始日期'],
  租约结束日期: ['租约到期日', '租赁结束日期'],
  租金: ['月租金', '月租', '房租'],
  水表上期读数: ['水表底数', '水表初始读数'],
  电表上期读数: ['电表底数', '电表初始读数'],
  当前房态: ['房态', '房间状态'],
  卧室数: ['卧室数量'],
  费用类型: ['费用类别', '费用项目'],
  收付方向: ['收支方向'],
  费用账期: ['账期'],
  付款截止日: ['账单到期日'],
};
export const targets = migrationSheets.map((sheet) => ({
  ...sheet,
  columns: [...sheet.columns, apartmentCode],
}));
export const fieldLabels = new Set(
  targets.flatMap(({ columns }) =>
    columns.flatMap(({ header }) => [header, ...(aliases[header] ?? [])]),
  ),
);
export function normalizeHeader(value: string) {
  return value
    .normalize('NFKC')
    .trim()
    .replace(/^\*\s*/, '')
    .replace(/\(应[收付]时\)$/, '')
    .replace(/\s+/g, '');
}

const templateColumns = {
  apartments: APARTMENT_IMPORT_COLUMNS,
  leases: IMPORT_COLUMNS,
  rooms: ROOM_IMPORT_COLUMNS,
  openingBills: OPENING_BILL_IMPORT_COLUMNS,
};

export function isTemplateSheet(
  name: string,
  target: (typeof targets)[number],
) {
  return (
    name.trim() === target.title ||
    (target.key === 'rooms' && name.trim() === LEGACY_ROOMS_SHEET_NAME) ||
    (target.key === 'openingBills' && name.trim() === '期初未结账单')
  );
}

/** 系统导出的标识仅能在原目标表的同名列上回读。 */
export function templateColumn(
  name: string,
  label: string,
  target: (typeof targets)[number],
) {
  if (!isTemplateSheet(name, target)) return;
  const legacy =
    target.key === 'leases'
      ? (
          { 押金: '房租押金', 钥匙押金: '当前钥匙押金' } as Record<
            string,
            string
          >
        )[label]
      : undefined;
  if (target.key === 'leases') {
    const column = [...IMPORT_COLUMNS, ...legacyLeaseColumns].find(
      (col) => normalizeHeader(col.header) === (legacy ?? label),
    );
    if (column || !label) return column;
    const name = label.replace(/^月费[:：]/, '');
    return { field: 'monthlyFee:' + name, header: '月费：' + name };
  }
  return templateColumns[target.key].find(
    (c) => normalizeHeader(c.header) === (legacy ?? label),
  );
}

/** 匹配只使用字段标题及已知别名；重复指向同一目标的来源列均留待核对。 */
export function suggestFields(
  name: string,
  headers: string[],
  target: (typeof targets)[number],
) {
  const matches = headers.map((header) => {
    const label = normalizeHeader(header);
    return (
      templateColumn(name, label, target)?.field ??
      target.columns.find(
        ({ header: title }) =>
          title === label || aliases[title]?.includes(label),
      )?.field ??
      ''
    );
  });
  return matches.map((field) =>
    matches.indexOf(field) === matches.lastIndexOf(field) ? field : '',
  );
}
