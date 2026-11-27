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
  title: ['183B46', 'FFFFFF'],
  section: ['216D70', 'FFFFFF'],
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
      bold: ['title', 'section', 'label'].includes(tone),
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

/** 明细首行可筛选，首个空行的格式提示可输入区域，并保留房号等文本的前导零。 */
export function styleDetailSheet(
  sheet: XLSX.WorkSheet,
  columns: ImportColumnDescriptor[],
  count: number,
) {
  const lastRow = Math.max(count, 1);
  sheet['!rows'] = [{ hpt: 34 }];
  sheet['!cols'] = columns.map(({ header }) => ({
    wch: Math.max(16, header.length * 2 + 6),
  }));
  const range = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: lastRow, c: columns.length - 1 },
  });
  sheet['!ref'] = range;
  sheet['!autofilter'] = { ref: range };
  columns.forEach((column, c) => {
    const letter = XLSX.utils.encode_col(c);
    registerImportChoices(
      sheet,
      column.field,
      `${letter}2:${letter}${MAX_IMPORT_ROWS + 1}`,
    );
    const label = sheet[XLSX.utils.encode_cell({ r: 0, c })] as XLSX.CellObject;
    label.s = cellStyle('section');
    for (let r = 1; r <= lastRow; r++) {
      const key = XLSX.utils.encode_cell({ r, c });
      const cell = (sheet[key] ??= { t: 's', v: '' }) as XLSX.CellObject;
      cell.s = cellStyle('input');
      if (!column.numeric && !column.date) cell.z = '@';
    }
  });
  registerBillTypeChoices(sheet, columns);
}
