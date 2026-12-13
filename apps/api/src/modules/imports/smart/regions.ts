import { executeLayout, planTarget } from './plan';
/** 复核操作只修改服务端来源图。重新划区后旧记录与依赖它的确认失效。 */
import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import {
  fieldLabels,
  normalizeHeader,
  targets,
} from '../parsers/sheet-field-matching';
import type {
  SmartActionDto,
  SmartReviewDto,
  SmartRegionDto,
  SmartSheetDto,
  SourceCellDto,
  SmartRecordDto,
} from '../dto/smart-review.dto';

function invalid(message = '该来源已变化，请刷新后核对'): never {
  throw new BadRequestException(message);
}
export function bounds(range: string) {
  if (!/^[A-Z]{1,2}[1-9]\d{0,3}(:[A-Z]{1,2}[1-9]\d{0,3})?$/.test(range))
    invalid('请输入 A1:D8 格式的区域');
  const { s, e } = XLSX.utils.decode_range(range);
  if (s.r > e.r || s.c > e.c || e.r >= 1002 || e.c >= 100)
    invalid('区域范围无效');
  return { row: s.r + 1, col: s.c + 1, bottom: e.r + 1, right: e.c + 1 };
}
type Box = ReturnType<typeof bounds>;
export const intersects = (a: Box, b: Box) =>
  a.row <= b.bottom &&
  b.row <= a.bottom &&
  a.col <= b.right &&
  b.col <= a.right;
const filled = (c: SourceCellDto) =>
  !!c.formula || (c.raw != null && c.raw !== '');

/** 按来源坐标展开，跨越多条记录的合并值不能自动分摊。 */
function listRecords(region: SmartRegionDto, cells: SourceCellDto[]) {
  const vertical = region.layout !== 'column';
  const axis = vertical ? 'row' : 'col',
    cross = vertical ? 'col' : 'row';
  const headers = new Map(
    cells.filter((c) => c[axis] === region.header).map((c) => [c[cross], c]),
  );
  const records = new Map<number, SmartRecordDto>();
  for (const c of [...cells].sort(
    (a, b) => a[axis] - b[axis] || a[cross] - b[cross],
  )) {
    if (c[axis] < (region.start ?? region.header + 1)) continue;
    const label = headers.get(c[cross]);
    if (!label) continue;
    const rec: SmartRecordDto = records.get(c[axis]) ?? {
      id: region.range + '!' + c[axis],
      fields: [],
    };
    rec.fields.push({
      label: label.display,
      labels: [label.ref],
      ref: c.ref,
      candidates: [c.ref],
    });
    records.set(c[axis], rec);
  }
  return [...records.values()];
}

/** 右、下分别沿合并边界搜寻最近的非空格。相同金额仍以坐标区分。 */
function formRecords(
  region: SmartRegionDto,
  cells: SourceCellDto[],
  labelRef?: string,
) {
  const originalLabels = new Set(
    region.records.flatMap((r) => r.fields.flatMap((f) => f.labels)),
  );
  if (labelRef) {
    if (!cells.some((c) => c.ref === labelRef && c.type === 's' && !c.formula))
      invalid('请选择本区域内的文本标签格');
    originalLabels.add(labelRef);
  }
  const labels = cells.filter(
    (c) =>
      c.type === 's' &&
      (fieldLabels.has(normalizeHeader(c.display.replace(/[:：]$/, ''))) ||
        /[:：]$/.test(c.display) ||
        originalLabels.has(c.ref)),
  );
  const indexed = new Map<string, SourceCellDto>();
  for (const c of cells)
    for (let r = c.row; r <= c.bottom; r++)
      for (let col = c.col; col <= c.right; col++)
        indexed.set(r + ',' + col, c);
  const known = new Set(labels);
  const fields = labels.map((label) => {
    const refs = new Set<string>();
    const scan = (r: number, c: number, dr: number, dc: number) => {
      for (let i = 1; i <= 3; i++) {
        const v = indexed.get(r + i * dr + ',' + (c + i * dc));
        if (!v) continue;
        if (!known.has(v)) refs.add(v.ref);
        break;
      }
    };
    for (let r = label.row; r <= label.bottom; r++) scan(r, label.right, 0, 1);
    for (let c = label.col; c <= label.right; c++) scan(label.bottom, c, 1, 0);
    return {
      label: label.display,
      labels: [label.ref],
      candidates: [...refs],
      ref: refs.size === 1 ? [...refs][0] : '',
    };
  });
  return fields.length ? [{ id: region.range + '!form', fields }] : [];
}

/** 编辑范围、表头或用途时从原件重建该区域；删除后裸露的数据重新进入未解释列表。 */
export function rebuild(
  sheet: SmartSheetDto,
  old: SmartRegionDto | undefined,
  input: SmartActionDto,
) {
  const {
    layout,
    target,
    header = 1,
    start = header + 1,
    nextRange = '',
  } = input;
  if (!layout || !targets.some((t) => t.key === target))
    invalid('请选择区域方向和台账');
  const box = bounds(nextRange);
  if (sheet.regions.some((r) => r !== old && intersects(bounds(r.range), box)))
    invalid('区域不能重叠，请先调整相邻区域');
  const cells = sheet.cells.filter((c) => intersects(c, box));
  if (
    cells.some(
      (c) =>
        c.row < box.row ||
        c.col < box.col ||
        c.bottom > box.bottom ||
        c.right > box.right,
    )
  )
    invalid('边界不能穿过合并格');
  if (
    layout !== 'repeat' &&
    layout !== 'form' &&
    (header < (layout === 'column' ? box.col : box.row) ||
      start <= header ||
      start > (layout === 'column' ? box.right : box.bottom))
  )
    invalid('请核对表头和数据起点');
  const region: SmartRegionDto = {
    range: nextRange,
    layout,
    header,
    start,
    target,
    confirmed: true,
    reasons: [],
    records: old?.records ?? [],
  };
  const populated = cells.filter(filled);
  region.records =
    layout === 'form'
      ? formRecords(region, populated, input.label)
      : executeLayout(region, populated, listRecords(region, populated));
  if (!region.records.length) invalid('未找到记录，请调整边界或表头');
  const changed = new Set(cells.map((c) => c.ref));
  sheet.excluded = sheet.excluded.filter((ref) => !changed.has(ref));
  if (old) sheet.regions[sheet.regions.indexOf(old)] = region;
  else sheet.regions.push(region);
}

/** 仅接受当前区域内确切存在的字段、记录和候选。批量操作只能映射同一表头。 */
export function applyReview(smart: SmartReviewDto, input: SmartActionDto) {
  const sheet = smart.sheets.find((s) => s.name === input.sheet) ?? invalid();
  const region = sheet.regions.find((r) => r.range === input.range);
  const action = input.action;
  smart.operations++;
  delete smart.confirmedLinks;
  if (action === 'region') {
    if (input.range && !region) invalid();
    if (!region && sheet.regions.length >= 128)
      invalid('每张表最多 128 个区域');
    return rebuild(sheet, region, input);
  }
  if (action === 'excludeCell') {
    const cell = sheet.cells.find((c) => c.ref === input.ref) ?? invalid();
    if (!['unresolved', 'excluded'].includes(cell.status))
      invalid('请通过对应字段或记录排除');
    sheet.excluded = sheet.excluded.includes(cell.ref)
      ? sheet.excluded.filter((x) => x !== cell.ref)
      : [...sheet.excluded, cell.ref];
    return;
  }
  if (!region) invalid();
  if (action === 'acceptPlan') {
    if (!region.needsApproval) invalid();
    delete region.needsApproval;
    region.confirmed = true;
    return;
  }
  if (action === 'delete') {
    sheet.regions = sheet.regions.filter((r) => r !== region);
    return;
  }
  if (action === 'excludeRegion') {
    region.excluded = !region.excluded;
    return;
  }
  const record = region.records.find((r) => r.id === input.record) ?? invalid();
  if (action === 'excludeRecord') {
    record.excluded = !record.excluded;
    return;
  }
  if (action === 'supplement') {
    const field = input.field;
    const target = planTarget(region);
    if (!field || !target?.columns.some((c) => c.field === field))
      invalid('请选择台账可编辑字段');
    const value = input.correction?.trim();
    const supplements = (record.supplements ??= {});
    if (!value) delete supplements[field];
    else {
      if (record.fields.some((f) => !f.excluded && f.selected === field))
        invalid('已有来源，请在对应字段更正');
      supplements[field] = value;
    }
    return;
  }
  const item =
    record.fields.find((f) => f.labels.at(-1) === input.label) ?? invalid();
  if (action === 'reset') {
    delete item.field;
    delete item.source;
    delete item.correction;
    delete item.excluded;
    return;
  }
  if (action !== 'field') invalid();
  if (input.field === 'exclude') {
    item.excluded = true;
    return;
  }
  const target = planTarget(region) ?? invalid('请先确认区域用途');
  if (
    !(target.key === 'leases' && input.field === 'monthlyFee') &&
    !target.columns.some((c) => c.field === input.field)
  )
    invalid('字段不属于当前台账');
  if (
    region.layout === 'unpivot' &&
    item.accepted === 'roomNo' &&
    (input.field !== 'roomNo' || input.correction)
  )
    invalid('共享房号不能改作其他字段或单独更正');
  if (input.ref && !item.candidates.includes(input.ref))
    invalid('来源不属于当前候选');
  if (input.bulk) {
    for (const rec of region.records) {
      if (rec.excluded) continue;
      for (const f of rec.fields)
        if (
          f.labels.at(-1) === input.label &&
          !f.excluded &&
          (!f.field || f === item)
        )
          f.field = input.field;
    }
    return;
  }
  item.excluded = false;
  item.field = input.field;
  item.source = input.ref || undefined;
  item.correction = input.correction?.trim() || undefined;
}
