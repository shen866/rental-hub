import { detailSections } from '../sheets/detail-form-sections';
import * as XLSX from 'xlsx';
import {
  registerBillTypeChoices,
  registerImportChoices,
} from './migration-list-validation';
import {
  MAX_IMPORT_ROWS,
  type ImportColumnDescriptor,
} from '../types/history-row.type';

const colors = {
  group: ['D7E8EC', '183B46'],
  title: ['183B46', 'FFFFFF'],
  section: ['216D70', 'FFFFFF'],
  required: ['894524', 'FFFFFF'],
  hint: ['E7F3F0', '28575B'],
  label: ['EEF2F4', '324E5A'],
  input: ['F4FAFF', '154C80'],
} as const;

export type SheetTone = keyof typeof colors;

/** 同一工作簿使用深色标题、浅灰标签和浅蓝输入格。 */
export function cellStyle(tone: SheetTone) {
  const [background, color] = colors[tone];
  const line = { style: 'thin', color: { rgb: 'D6E2E5' } };
  return {
    fill: { patternType: 'solid', fgColor: { rgb: background } },
    font: {
      name: 'Microsoft YaHei',
      sz: tone === 'title' ? 17 : 11,
      color: { rgb: color },
      bold: ['group', 'title', 'section', 'required', 'label'].includes(tone),
    },
    alignment: {
      vertical: 'center',
      horizontal: 'left',
      indent: 1,
      wrapText: true,
    },
    border: { bottom: line, right: line },
  };
}

export function migrationColumnTitle(column: ImportColumnDescriptor) {
  if (column.requiredForDirection)
    return `* ${column.header}（${column.requiredForDirection}时）`;
  return column.required ? `* ${column.header}` : column.header;
}

export function hasDetailSections(sheetName: string) {
  return Object.hasOwn(detailSections, sheetName);
}

export function isDetailSectionRow(sheetName: string, row: unknown[]) {
  const headings = Object.values(detailSections[sheetName] ?? {}).map(
    (text) => text.split('\n')[0],
  );
  return row.some(
    (value) =>
      typeof value === 'string' &&
      value.includes('\n') &&
      headings.includes(value.split('\n')[0]),
  );
}

/** 合并连续业务列，在顶行写入分组和提示，系统导出标识保留独立的隐藏列。 */
function writeDetailSections(
  sheet: XLSX.WorkSheet,
  name: string,
  columns: ImportColumnDescriptor[],
) {
  const starts = columns.flatMap((column, c) => {
    const caption = detailSections[name][column.field];
    return caption && !column.systemManaged ? [{ c, caption }] : [];
  });
  const hidden = columns.findIndex((col) => col.systemManaged);
  const end = hidden < 0 ? columns.length : hidden;
  sheet['!merges'] = [];
  starts.forEach(({ c, caption }, i) => {
    const last = (starts[i + 1]?.c ?? end) - 1;
    sheet[XLSX.utils.encode_cell({ r: 0, c })] = {
      t: 's',
      v: caption,
      s: cellStyle('group'),
    };
    if (last > c)
      sheet['!merges']!.push({ s: { r: 0, c }, e: { r: 0, c: last } });
  });
}

/** 字段名行可筛选，首个空行的格式提示可输入区域，并保留房号等文本的前导零。 */
export function styleDetailSheet(
  sheet: XLSX.WorkSheet,
  columns: ImportColumnDescriptor[],
  count: number,
  name: string,
) {
  const header = hasDetailSections(name) ? 1 : 0;
  const firstData = header + 2;
  const lastRow = header + Math.max(count, 1);
  if (header) writeDetailSections(sheet, name, columns);
  sheet['!rows'] = [...(header ? [{ hpt: 56 }] : []), { hpt: 34 }];
  sheet['!cols'] = columns.map(({ header }) => ({
    wch: Math.max(16, header.length * 2 + 6),
  }));
  const range = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: lastRow, c: columns.length - 1 },
  });
  sheet['!ref'] = range;
  sheet['!autofilter'] = {
    ref: XLSX.utils.encode_range({
      s: { r: header, c: 0 },
      e: { r: lastRow, c: columns.length - 1 },
    }),
  };
  columns.forEach((column, c) => {
    const letter = XLSX.utils.encode_col(c);
    registerImportChoices(
      sheet,
      column.field,
      `${letter}${firstData}:${letter}${firstData + MAX_IMPORT_ROWS - 1}`,
    );
    const label = sheet[
      XLSX.utils.encode_cell({ r: header, c })
    ] as XLSX.CellObject;
    label.s = cellStyle(
      column.required || column.requiredForDirection ? 'required' : 'section',
    );
    for (let r = header + 1; r <= lastRow; r++) {
      const key = XLSX.utils.encode_cell({ r, c });
      const cell = (sheet[key] ??= { t: 's', v: '' }) as XLSX.CellObject;
      cell.s = cellStyle('input');
      if (!column.numeric && !column.date) cell.z = '@';
    }
  });
  registerBillTypeChoices(sheet, columns, firstData);
}
