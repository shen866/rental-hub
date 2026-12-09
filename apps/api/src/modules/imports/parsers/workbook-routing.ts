import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import * as XLSX from 'xlsx';
import {
  assertSheetDimensions,
  inspectLayout,
  listPositions,
} from './sheet-layout';
import type { SourceSheetDto } from '../dto/workbook-preview.dto';
import {
  isTemplateSheet,
  suggestFields,
  targets,
} from './sheet-field-matching';

const namedEntities = new Map(
  targets.flatMap((target) =>
    ['列表', '详情', '详情表'].map(
      (suffix) => [target.rowLabel + suffix, target.key] as const,
    ),
  ),
);

/** 精确业务表名优先，其余按各台账唯一字段命中数分类；零命中或并列时留给人工。 */
function classifyTarget(
  name: string,
  suggestions: { target: string; fields: string[] }[],
) {
  const named =
    targets.find((target) => isTemplateSheet(name, target))?.key ??
    namedEntities.get(name.trim());
  if (named) return named;
  const scores = suggestions.map(({ fields }) => fields.filter(Boolean).length);
  const max = Math.max(...scores);
  return max > 0 && scores.indexOf(max) === scores.lastIndexOf(max)
    ? suggestions[scores.indexOf(max)].target
    : '';
}

/** 对一张非空工作表确定布局、目标台账和候选字段，样例只供人工核对。 */
function routeSheet(
  name: string,
  sheet: XLSX.WorkSheet,
  range: XLSX.Range,
  previous?: SourceSheetDto,
) {
  const display = (pos: XLSX.CellAddress) => {
    const cell = sheet[XLSX.utils.encode_cell(pos)] as
      XLSX.CellObject | undefined;
    return cell ? XLSX.utils.format_cell(cell) : '';
  };
  // 已打开的映射按位置保存；旧版列表重放时仍用当时看到的原表头。
  const originalColumns = listPositions(range, range.s.r);
  const reuseList =
    previous &&
    previous.layout !== 'detail' &&
    previous.headers.length === originalColumns.length &&
    originalColumns.every(
      ({ label }, i) => display(label) === previous.headers[i],
    );
  const layout = reuseList
    ? { kind: 'list' as const, positions: originalColumns }
    : inspectLayout(sheet, range, name);
  const headers = layout.positions.map(({ label }) => display(label));
  if (
    previous &&
    (headers.length !== previous.headers.length ||
      headers.some((h, i) => previous.headers[i] !== h))
  )
    throw new BadRequestException('原字段布局已变化，请替换文件后重新核对映射');
  const samples = layout.positions.map(({ value }) => {
    const last =
      layout.kind === 'detail' ? value.r : Math.min(value.r + 4, range.e.r);
    for (let r = value.r; r <= last; r++) {
      const text = display({ r, c: value.c });
      if (text) return text.slice(0, 60);
    }
    return '';
  });
  const suggestions = targets.map((target) => ({
    target: target.key,
    fields: suggestFields(name, headers, target),
  }));
  const auxiliary = ['填写说明', '校验问题'].includes(name.trim());
  const suggestedTarget = auxiliary ? '' : classifyTarget(name, suggestions);
  return {
    sheet,
    range,
    layout,
    auxiliary,
    preview: {
      name,
      layout: layout.kind,
      headers,
      samples,
      suggestedTarget,
      suggestions,
    },
  };
}

/** 保留原工作表顺序与文件摘要，人工更改映射时按同一来源重放。 */
export function routeWorkbook(
  book: XLSX.WorkBook,
  buffer: Buffer,
  previousSheets?: SourceSheetDto[],
) {
  if (book.SheetNames.length > 12)
    throw new BadRequestException(
      '智能导入每个文件最多 12 张工作表，请拆分文件',
    );
  const sources = book.SheetNames.flatMap((name) => {
    const sheet = book.Sheets[name];
    const range = assertSheetDimensions(sheet);
    return range
      ? [
          routeSheet(
            name,
            sheet,
            range,
            previousSheets?.find((s) => s.name === name),
          ),
        ]
      : [];
  });
  if (!sources.length) throw new BadRequestException('没有可识别的工作表');
  return {
    sources,
    preview: {
      digest: createHash('sha256').update(buffer).digest('hex'),
      sheets: sources.map((s) => s.preview),
    },
  };
}
export type RoutedSheet = ReturnType<typeof routeWorkbook>['sources'][number];
