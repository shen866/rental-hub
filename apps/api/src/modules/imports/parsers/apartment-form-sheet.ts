import { exportedBillingMonth } from '../billing-month';
import { registerImportChoices } from './migration-list-validation';
import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { apartmentFormSections } from '../apartment-form-sections';
import { APARTMENT_IMPORT_COLUMNS } from '../apartment-import-columns';
import type {
  ApartmentImportRow,
  ApartmentImportRowField,
} from '../types/apartment-row.type';
import type { ImportColumnDescriptor } from '../types/history-row.type';
import {
  cellStyle,
  migrationColumnTitle,
  type SheetTone,
} from './migration-sheet-style';

const title = '公寓迁入登记表';
const width = 5;
const columns = new Map(
  APARTMENT_IMPORT_COLUMNS.map((column) => [column.field, column]),
);

/** 标签、输入格及问题表共用同一组坐标。 */
function formLayout(withLegacyCode = false) {
  const bands = [
    {
      r: 0,
      text: '填写说明｜每个文件填写一套公寓。请在浅蓝色格内填写，有下拉选项时可直接选择，* 为必填，新建公寓须填地址，日期用 YYYY-MM-DD。\n租约费用留空时沿用公寓通用标准，填 0 表示免收。公寓和租约编号由系统生成。历史账单可选填，应收按房间号关联，应付归属本公寓。\n已出账至月份填 YYYY-MM 或「尚未出账」，留空按迁入日接续。租约按房间自动建档。',
      tone: 'hint' as SheetTone,
    },
    { r: 1, text: title, tone: 'title' as SheetTone },
  ];
  const fields: {
    field: ApartmentImportRowField;
    column: ImportColumnDescriptor;
    label: string;
    input: string;
  }[] = [];
  let r = 3;
  for (const section of apartmentFormSections) {
    bands.push({
      r: r++,
      text:
        section.title === '租客通用费用'
          ? section.title + '　｜　租约留空时继承，填 0 表示免收'
          : section.title,
      tone: 'section',
    });
    for (const group of section.fields) {
      fields.push(
        ...(withLegacyCode && group[0] === 'apartmentName'
          ? ['apartmentCode' as const, ...group]
          : group
        ).map((field, c) => ({
          field,
          column: columns.get(field)!,
          label: XLSX.utils.encode_cell({ r, c }),
          input: XLSX.utils.encode_cell({ r: r + 1, c }),
        })),
      );
      r += 2;
    }
    r++;
  }
  return { bands, fields, lastRow: r - 2 };
}
const layout = formLayout();
function addressesFor(form: ReturnType<typeof formLayout>) {
  return new Set([
    ...form.fields.flatMap(({ label, input }) => [label, input]),
    ...form.bands.map(({ r }) => XLSX.utils.encode_cell({ r, c: 0 })),
  ]);
}

export function apartmentInputAddress(field?: string) {
  return layout.fields.find((entry) => entry.field === field)?.input;
}

/** 生成单公寓首页；所有输入单元格与读取映射共用布局。 */
export function buildApartmentForm(row?: ApartmentImportRow) {
  const sheet: XLSX.WorkSheet = {};
  sheet['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: layout.lastRow, c: width - 1 },
  });
  sheet['!cols'] = [22, 22, 32, 28, 26].map((wch) => ({ wch }));
  sheet['!rows'] = Array.from({ length: layout.lastRow + 1 }, () => ({
    hpt: 24,
  }));
  sheet['!merges'] = layout.bands.map(({ r }) => ({
    s: { r, c: 0 },
    e: { r, c: width - 1 },
  }));
  for (const { r, text, tone } of layout.bands) {
    if (r > 1) sheet['!rows'][r - 1] = { hpt: 8 };
    sheet['!rows'][r] = {
      hpt: tone === 'hint' ? 66 : tone === 'title' ? 40 : 28,
    };
    sheet[XLSX.utils.encode_cell({ r, c: 0 })] = {
      t: 's',
      v: text,
      s: cellStyle(tone),
    };
  }
  for (const { field, column, label, input } of layout.fields) {
    registerImportChoices(sheet, field, input);
    sheet[label] = {
      t: 's',
      v: migrationColumnTitle(column),
      s: cellStyle('label'),
    };
    const value =
      row?.[field] ??
      (field === 'billedThroughMonth' && row?.nextBillingDate
        ? exportedBillingMonth(
            row.nextBillingDate,
            row.rentStartDate ?? row.startDate,
            row.rentCycle,
          )
        : '');
    sheet[input] = {
      t: typeof value === 'number' ? 'n' : 's',
      v: value,
      s: cellStyle('input'),
      z: column.numeric ? 'General' : '@',
    };
  }
  return sheet;
}

/** 旧版横表直接解析；新版固定表单校验标签后转换为同一条公寓记录。 */
export function apartmentTable(sheet: XLSX.WorkSheet) {
  const legacyForm = (sheet.A1 as XLSX.CellObject | undefined)?.v === title;
  if (!legacyForm && (sheet.A2 as XLSX.CellObject | undefined)?.v !== title)
    return sheet;
  const hasLegacyCode =
    (sheet.A5 as XLSX.CellObject | undefined)?.v === '* 公寓编号';
  const base = hasLegacyCode ? formLayout(true) : layout;
  const inputLayout = {
    ...base,
    fields: base.fields.map((entry) =>
      entry.field === 'billedThroughMonth' &&
      (sheet[entry.label] as XLSX.CellObject | undefined)?.v === '下次出账日'
        ? {
            ...entry,
            field: 'nextBillingDate' as const,
            column: columns.get('nextBillingDate')!,
          }
        : entry,
    ),
  };
  const formAddresses = addressesFor(inputLayout);
  for (const [address, entry] of Object.entries(sheet)) {
    const cell = entry as XLSX.CellObject;
    if (
      !address.startsWith('!') &&
      !formAddresses.has(address) &&
      !(
        legacyForm &&
        (sheet.E19 as XLSX.CellObject | undefined)?.v === '备注' &&
        ['E19', 'E20'].includes(address)
      ) &&
      (cell.f || (cell.v != null && cell.v !== ''))
    )
      throw new BadRequestException(
        `公寓台账 ${address} 超出填写区域，请将每套公寓单独保存为一份工作簿`,
      );
  }
  const table = XLSX.utils.aoa_to_sheet([
    inputLayout.fields.map(({ column }) => column.header),
  ]);
  table['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: 1, c: inputLayout.fields.length - 1 },
  });
  inputLayout.fields.forEach(({ label, input, column }, c) => {
    if (
      (sheet[label] as XLSX.CellObject | undefined)?.v !==
      (column.field === 'apartmentCode'
        ? '* 公寓编号'
        : migrationColumnTitle(column))
    )
      throw new BadRequestException(
        `公寓台账 ${label} 应为「${column.header}」，请保留模板布局`,
      );
    const value = sheet[input] as XLSX.CellObject | undefined;
    if (value?.f && value.v == null)
      throw new BadRequestException(`公寓台账 ${input} 的公式没有计算值`);
    if (value) table[XLSX.utils.encode_cell({ r: 1, c })] = value;
  });
  return table;
}
