import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import type { SheetMappingDto } from '../dto/workbook-preview.dto';
import type { MigrationSheetKey } from '../types/migration-sheet.type';
import type { RoutedSheet } from './workbook-routing';
import {
  legacyBillingMonth,
  normalizeHeader,
  targets,
  templateColumn,
} from './sheet-field-matching';

type Column = { index: number; header: string };

/** 按原单元格复制已选值，保留日期及数字显示格式，拒绝未经复核的公式。 */
function copyValue(
  source: RoutedSheet,
  input: XLSX.CellAddress,
  output: XLSX.WorkSheet,
  to: XLSX.CellAddress,
) {
  const address = XLSX.utils.encode_cell(input);
  const cell = source.sheet[address] as XLSX.CellObject | undefined;
  if (!cell) return;
  if (cell.t === 'e' || cell.t === 'b')
    throw new BadRequestException(
      `「${source.preview.name}」${address} 请填写有效的文本、日期或数字`,
    );
  if (cell.f)
    throw new BadRequestException(
      `「${source.preview.name}」${address} 包含公式，请使用智能复核或核实后粘贴为值`,
    );
  output[XLSX.utils.encode_cell(to)] = cell;
}

/** 列表按来源列逐行展开，保留原始行号以定位批次问题。 */
function parseList(source: RoutedSheet, columns: Column[]) {
  const headerRow = source.layout.positions[0].label.r;
  const sheet: XLSX.WorkSheet = {
    '!ref': XLSX.utils.encode_range({
      s: { r: headerRow, c: source.range.s.c },
      e: source.range.e,
    }),
  };
  for (const { index, header } of columns) {
    const { label } = source.layout.positions[index];
    sheet[XLSX.utils.encode_cell(label)] = { t: 's', v: header };
    for (let r = headerRow + 1; r <= source.range.e.r; r++) {
      const pos = { r, c: label.c };
      copyValue(source, pos, sheet, pos);
    }
  }
  return sheet;
}

/** 详情按每个字段的标签和值坐标聚合，同一张表生成一条逻辑记录。 */
function parseDetail(source: RoutedSheet, columns: Column[]) {
  const sheet: XLSX.WorkSheet = {
    '!ref': XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: 1, c: columns.length - 1 },
    }),
  };
  for (const [c, { index, header }] of columns.entries()) {
    sheet[XLSX.utils.encode_cell({ r: 0, c })] = { t: 's', v: header };
    copyValue(source, source.layout.positions[index].value, sheet, { r: 1, c });
  }
  return sheet;
}

const parsers = {
  apartments: { detail: parseDetail, list: parseList },
  rooms: { detail: parseDetail, list: parseList },
  leases: { detail: parseDetail, list: parseList },
  openingBills: { detail: parseDetail, list: parseList },
} satisfies Record<
  MigrationSheetKey,
  Record<RoutedSheet['layout']['kind'], typeof parseList>
>;

// 已开单不等于已收付，自动映射前就应检查原表头，避免旧字段被丢弃或当作月费。
export function assertSettlementHeaders(headers: string[], name: string) {
  if (headers.some((header) => normalizeHeader(header) === legacyBillingMonth))
    throw new BadRequestException(
      `「${name}」请核对旧台账的收付情况，将「已出账至月份」更新为「账单已结清月份」后重新上传`,
    );
}

/** 手工修改目标后用新台账的字段白名单和解析器重新提取，系统标识只允许从对应模板读取。 */
export function parseRoutedSheet(
  source: RoutedSheet,
  selection: SheetMappingDto,
) {
  const { name, target, fields } = selection;
  const definition = targets.find((t) => t.key === target);
  if (!definition) throw new BadRequestException(`「${name}」目标工作表无效`);
  if (target === 'apartments' || target === 'leases')
    assertSettlementHeaders(source.preview.headers, name);
  const selected = fields.filter(Boolean);
  if (
    !selected.length ||
    fields.length !== source.layout.positions.length ||
    new Set(selected).size !== selected.length
  )
    throw new BadRequestException(`「${name}」列映射缺失或重复`);
  const columns = fields.flatMap((field, index) => {
    if (!field) return [];
    const system = templateColumn(
      name,
      normalizeHeader(source.preview.headers[index]),
      definition,
    );
    const column =
      definition.columns.find((col) => col.field === field) ??
      (system?.field === field ? system : undefined);
    if (!column) throw new BadRequestException(`「${name}」包含无效目标字段`);
    return [{ index, header: column.header }];
  });
  const missing = definition.columns
    .filter((col) => col.required && !selected.includes(col.field))
    .map((col) => col.header);
  const parse = parsers[definition.key][source.layout.kind];
  return { key: definition.key, sheet: parse(source, columns), missing };
}
