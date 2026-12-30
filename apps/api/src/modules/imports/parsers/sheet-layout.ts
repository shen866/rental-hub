import {
  LEGACY_ROOMS_SHEET_NAME,
  ROOMS_SHEET_NAME,
} from '../sheets/operation-import-columns';
import { isDetailSectionRow } from './migration-sheet-style';
import * as XLSX from 'xlsx';
import { BadRequestException } from '@nestjs/common';
import { MAX_IMPORT_ROWS } from '../types/history-row.type';
import { apartmentFormSections } from '../sheets/apartment-form-sections';
import { fieldLabels, normalizeHeader } from './sheet-field-matching';

const MAX_COLUMNS = 100;
const formHeadings = new Set([
  '公寓迁入登记表',
  '填写说明',
  ...apartmentFormSections.map(({ title }) => title),
]);
/** 校验有效区域大小，返回用于定位实际 Excel 行列的范围。 */
export function assertSheetDimensions(worksheet: XLSX.WorkSheet) {
  const ref = worksheet['!ref'];
  if (!ref) return;
  const range = XLSX.utils.decode_range(ref);
  if (
    range.e.r - range.s.r > MAX_IMPORT_ROWS + 1 ||
    range.e.c - range.s.c >= MAX_COLUMNS
  )
    throw new BadRequestException(
      `工作表范围超过上限（最多 ${MAX_IMPORT_ROWS} 行、${MAX_COLUMNS} 列）`,
    );
  return range;
}

type FieldPosition = { label: XLSX.CellAddress; value: XLSX.CellAddress };
export type SheetLayout = {
  kind: 'detail' | 'list';
  positions: FieldPosition[];
};

function hasValue(cell?: XLSX.CellObject) {
  return !!cell && (cell.f != null || (cell.v != null && cell.v !== ''));
}

function knownLabel(cell?: XLSX.CellObject) {
  return (
    typeof cell?.v === 'string' && fieldLabels.has(normalizeHeader(cell.v))
  );
}

export function listPositions(range: XLSX.Range, row: number) {
  return Array.from({ length: range.e.c - range.s.c + 1 }, (_, i) => ({
    label: { r: row, c: range.s.c + i },
    value: { r: row + 1, c: range.s.c + i },
  }));
}

/** 纵向详情要求字段列和值列分离，避免把只含一条记录的普通明细表转置。 */
function verticalFields(
  range: XLSX.Range,
  first: number,
  cellAt: (r: number, c: number) => XLSX.CellObject | undefined,
  bands: Set<number>,
  namedDetail: boolean,
  name: string,
) {
  if (range.e.c - range.s.c !== 1 || knownLabel(cellAt(first, range.e.c)))
    return;
  const vertical: FieldPosition[] = [];
  const labels = new Set<string>();

  for (let r = first; r <= range.e.r; r++) {
    if (
      bands.has(r) ||
      (!hasValue(cellAt(r, range.s.c)) && !hasValue(cellAt(r, range.e.c)))
    )
      continue;
    const label = cellAt(r, range.s.c);
    if (typeof label?.v !== 'string' || !label.v.trim() || label.f) {
      return;
    }
    if (knownLabel(label)) labels.add(normalizeHeader(label.v));
    vertical.push({ label: { r, c: range.s.c }, value: { r, c: range.e.c } });
  }
  if (
    labels.size >= 2 ||
    (namedDetail && vertical.length === 1 && labels.size === 1)
  ) {
    if (vertical.length > MAX_COLUMNS)
      throw new BadRequestException(
        `「${name}」详情字段超过 ${MAX_COLUMNS} 个`,
      );
    return vertical;
  }
}

/** 只标记字段、取值坐标与布局，保留原始工作表供分流后的解析器读取。 */
export function inspectLayout(
  sheet: XLSX.WorkSheet,
  range: XLSX.Range,
  name: string,
): SheetLayout {
  const { s, e } = range;
  const mergedRows = new Set(
    (sheet['!merges'] ?? [])
      .filter(
        (m) =>
          m.s.r === m.e.r && m.s.c === s.c && m.e.c > m.s.c && m.e.c >= e.c,
      )
      .map((m) => m.s.r),
  );
  // 未保留合并格式的系统登记表，也可由其分区名定位。
  const bands = new Set<number>();
  const cellAt = (r: number, c: number) =>
    sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
  const rowCells = (r: number) =>
    Array.from({ length: e.c - s.c + 1 }, (_, i) => cellAt(r, s.c + i));
  for (let r = s.r; r <= e.r; r++) {
    const value: unknown = cellAt(r, s.c)?.v;
    if (typeof value !== 'string') continue;
    const heading = value.split(/[｜|]/, 1)[0].trim();
    if (
      (formHeadings.has(heading) ||
        mergedRows.has(r) ||
        (r === s.r &&
          heading === name.trim() &&
          !knownLabel(cellAt(r, s.c)))) &&
      !rowCells(r).slice(1).some(hasValue)
    )
      bands.add(r);
  }

  const sections = [...bands].filter(
    (r) => r < e.r && !bands.has(r + 1) && rowCells(r + 1).some(knownLabel),
  );
  // 两列纵向详情：左列连续出现不同的字段名，右列给出值。首行多字段优先按列表。
  let first = s.r;
  while (first < e.r && (bands.has(first) || !rowCells(first).some(hasValue)))
    first++;
  if (
    isDetailSectionRow(
      name.trim() === LEGACY_ROOMS_SHEET_NAME ? ROOMS_SHEET_NAME : name,
      rowCells(first).map((cell) => cell?.v),
    )
  )
    first++;
  const namedDetail = /详情(?:表)?$/.test(name.trim());
  if (sections.length < 2) {
    const vertical = verticalFields(
      range,
      first,
      cellAt,
      bands,
      namedDetail,
      name,
    );
    if (vertical) return { kind: 'detail', positions: vertical };
    const repeatedLabels =
      namedDetail &&
      rowCells(first).some(knownLabel) &&
      Array.from(
        { length: Math.max(0, e.r - first - 1) },
        (_, i) => first + i + 2,
      ).some((r) => rowCells(r).filter(knownLabel).length >= 2);
    if (!repeatedLabels) {
      const columns = listPositions(range, first);
      return {
        kind: namedDetail && e.r === first + 1 ? 'detail' : 'list',
        positions: columns,
      };
    }
  }
  const positions: FieldPosition[] = [];
  let afterBand = false;
  for (let r = s.r; r <= e.r; r++) {
    if (bands.has(r)) {
      afterBand = true;
      continue;
    }
    const labels = rowCells(r);
    if (!labels.some(hasValue)) continue;
    if (
      (!afterBand && !labels.some(knownLabel)) ||
      labels.some(
        (cell) => hasValue(cell) && (typeof cell?.v !== 'string' || cell.f),
      )
    ) {
      throw new BadRequestException(
        `「${name}」第 ${r + 1} 行无法识别为字段名，分区登记表每组字段下只能填写一行数据${name === '公寓台账' ? '，多栋公寓请按公寓拆分文件' : ''}`,
      );
    }
    if (bands.has(r + 1))
      throw new BadRequestException(
        `「${name}」第 ${r + 1} 行字段下方是标题，请保留单独的取值行`,
      );
    for (const [i, label] of labels.entries()) {
      const value = cellAt(r + 1, s.c + i);
      if (!hasValue(label)) {
        if (hasValue(value))
          throw new BadRequestException(
            `「${name}」${XLSX.utils.encode_cell({ r: r + 1, c: s.c + i })} 上方缺少字段名`,
          );
        continue;
      }
      if (positions.length >= MAX_COLUMNS)
        throw new BadRequestException(
          `「${name}」分区字段超过 ${MAX_COLUMNS} 个`,
        );
      if (value?.f)
        throw new BadRequestException(
          `「${name}」${XLSX.utils.encode_cell({ r: r + 1, c: s.c + i })} 包含公式，请使用智能复核或核实后粘贴为值`,
        );
      positions.push({
        label: { r, c: s.c + i },
        value: { r: r + 1, c: s.c + i },
      });
    }
    afterBand = false;
    r++;
  }
  return { kind: 'detail', positions };
}
