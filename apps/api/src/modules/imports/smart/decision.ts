import { planTarget, roomExtras } from './plan';
/** 正式放行策略。先独立验证来源和字段，再投影到正式四表；每个未消费的非空格单独回查。 */
import { ROOM_IMPORT_STATUSES } from '../sheets/operation-import-columns';
import { monthlyFeesSchema } from '../billing/lease-fees';
import * as XLSX from 'xlsx';
import type {
  SmartReviewDto,
  SmartRegionDto,
  SmartSheetDto,
  SourceCellDto,
  SmartFieldDto,
} from '../dto/smart-review.dto';
import {
  normalizeHeader,
  suggestFields,
  targets,
} from '../parsers/sheet-field-matching';
import type { ImportColumnDescriptor } from '../types/history-row.type';
import { MAX_IMPORT_ROWS } from '../types/history-row.type';
import type { MigrationBatchRows } from '../types/migration-batch.type';
import { normalizeHistoryDate } from '../validators/history-row.validator';
import { bounds, intersects } from './regions';

const ssf = XLSX.SSF as {
  is_date: (format: string) => boolean;
  parse_date_code: (
    serial: number,
  ) => { y: number; m: number; d: number; T: number } | null;
};
type Target = (typeof targets)[number];
const shared = new Set([
  'roomNo',
  'tenantName',
  'rentAmount',
  'depositAmount',
  'startDate',
  'waterBaseline',
  'powerBaseline',
]);
const leaf = (label: string) =>
  label
    .split(' / ')
    .at(-1)!
    .replace(/[:：]$/, '');
const valueRef = (f: SmartFieldDto) => f.source || f.ref;
const messages = {
  structure: '请先确认区域范围、表头、方向和用途',
  mapping: '请选择对应的业务字段或排除',
  source: '存在多个可能来源或缺少值，请选格',
  conflict: '标签含义存在歧义，请核对字段',
  formula: '公式或错误值不能直接迁入，请填写核实后的值',
  hidden: '包含隐藏来源，请核对后确认',
  duplicate: '字段或来源重复，请更换来源或排除重复项',
  invalid: '原值格式、精度或类型不符，请更正',
  evidence: '来源证据不足，请核对原格和字段',
  outlier: '原值与同区域同字段的中位数偏差较大，请核对金额和单位',
};
type Code = keyof typeof messages;

/** 只在有独有业务锚点且用途唯一时推荐台账，房号本身不足以判断。 */
export function inferTarget(region: SmartRegionDto) {
  const labels = [
    ...new Set(
      region.records.flatMap((r) => r.fields.map((f) => leaf(f.label))),
    ),
  ];
  const matches = targets.map((t) => ({
    t,
    keys: suggestFields('', labels, t).filter(Boolean),
  }));
  const choices = matches.filter(({ keys }) =>
    keys.some(
      (k) =>
        targets.filter((t) => t.columns.some((c) => c.field === k)).length ===
        1,
    ),
  );
  if (choices.length !== 1) return;
  const target = choices[0].t.key;
  // 收款登记也有房号和承租人，不能仅凭身份列推断需要新建租约。
  if (
    target === 'leases' &&
    region.records.some((r) =>
      r.fields.some(
        (f) =>
          /应收|实收|到账|收缴|已收金额/.test(f.label) ||
          f.accepted === 'receivableAmount' ||
          f.accepted === 'receivedAmount',
      ),
    )
  )
    return;
  return target;
}

/** 按正式列定义转换。日期序列必须有日期格式，编号使用显示文本，金额不做四舍五入。 */
function normalize(
  c: Pick<SourceCellDto, 'raw' | 'format' | 'display'>,
  column: ImportColumnDescriptor,
  correction: string | undefined,
  date1904: boolean,
) {
  const raw = correction ?? c.raw;
  if (raw == null || typeof raw === 'boolean' || !String(raw).trim()) return;
  const date = typeof raw === 'number' && ssf.is_date(c.format ?? '');
  if (column.numeric) {
    if (date || !/^[-+]?\d+(\.\d+)?$/.test(String(raw).trim())) return;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 99999999) return;
    if (
      !/Baseline/.test(column.field) &&
      (String(raw).trim().split('.')[1]?.length ?? 0) > 2
    )
      return;
    return n;
  }
  if (date) {
    if (!column.date && column.field !== 'settledThroughMonth') return;
    const d = ssf.parse_date_code(Number(raw) + (date1904 ? 1462 : 0));
    if (!d || d.T) return;
    const formatted = normalizeHistoryDate([d.y, d.m, d.d].join('-'));
    return column.field === 'settledThroughMonth'
      ? formatted?.slice(0, 7)
      : (formatted ?? undefined);
  }
  if (column.date) return normalizeHistoryDate(String(raw)) ?? undefined;
  if (column.field === 'tenantName' && typeof raw !== 'string') return;
  return (
    (
      correction ?? (typeof raw === 'number' ? c.display : String(raw))
    ).trim() || undefined
  );
}

/** 不信任模型输出。来源选择、字段确认、风险解除分别校验，批量映射不能解除来源风险。 */
function verify(
  f: SmartFieldDto,
  cell: SourceCellDto | undefined,
  labels: SourceCellDto[],
  region: SmartRegionDto,
  target: Target | undefined,
  duplicates: boolean,
  residentLease: boolean,
  date1904: boolean,
) {
  const key = f.selected;
  const column =
    target?.key === 'leases' && key === 'monthlyFee'
      ? { header: f.label, field: key, numeric: true }
      : target?.columns.find((c) => c.field === key);
  if (region.issue) return { code: 'structure' as Code };
  if (
    !cell ||
    !f.candidates.includes(cell.ref) ||
    (!f.source && f.candidates.length !== 1)
  )
    return { code: 'source' as Code };
  if (duplicates || !labels.length || labels.length !== f.labels.length)
    return { code: 'duplicate' as Code };
  if (!column || !key) return { code: 'mapping' as Code };
  if ((cell.formula || cell.type === 'e' || cell.type === 'b') && !f.correction)
    return { code: 'formula' as Code };
  if (labels.some((l) => l.formula || l.hidden) || cell.hidden) {
    if (!f.source) return { code: 'hidden' as Code };
  }
  const value = normalize(cell, column, f.correction, date1904);
  if (
    !f.field &&
    f.semantic?.approved &&
    f.semantic.key === key &&
    ((key === 'status' && !ROOM_IMPORT_STATUSES.has(String(value))) ||
      (/Phone$/.test(key) &&
        !/^\+?[0-9][0-9 -]{4,18}[0-9]$/.test(String(value))) ||
      (/Count$/.test(key) &&
        (!Number.isSafeInteger(value) || Number(value) > 99)))
  )
    return { code: 'invalid' as Code };
  if (!f.field && f.reason === 'outlier') return { code: 'outlier' as Code };
  if (value === undefined) return { code: 'invalid' as Code };
  if (!f.field && f.recommendation && f.recommendedBy !== '交叉表')
    return { code: 'evidence' as Code };
  if (!f.field) {
    const parent = f.label.split(' / ').slice(0, -1).join('');
    const ambiguous = /^(房租|押金|租金|月租|合同开始日期)$/.test(
      normalizeHeader(leaf(f.label)),
    );
    const leaseContext =
      target?.key === 'leases' &&
      f.accepted === key &&
      (/租约|合同/.test(parent) ||
        (residentLease && ['月租', '合同开始日期'].includes(leaf(f.label)))) &&
      !/房东|业主|整租/.test(parent);
    if (
      (ambiguous && !leaseContext) ||
      /合计|小计|总计|备注|说明/.test(cell.display) ||
      /房东|业主|整租|应收|实收|本期|余额|汇总/.test(parent)
    )
      return { code: 'conflict' as Code };
    if (
      (shared.has(key) &&
        f.accepted !== key &&
        !(
          f.semantic?.approved &&
          f.semantic.target === target?.key &&
          f.semantic.key === key &&
          !f.accepted
        )) ||
      f.reason === 'invalid' ||
      cell.ref.includes(':') ||
      (!region.confirmed && !f.accepted && region.layout === 'form')
    )
      return { code: 'evidence' as Code };
  }
  return { value };
}

/** 以坐标统计争用，避免先遇到的记录抢占重复来源。 */
function frequencies(values: string[]) {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  return counts;
}

/** 同一物理区域只生成一种业务行；用户排除不计作缺失。 */
function project(
  sheet: SmartSheetDto,
  region: SmartRegionDto,
  byRef: Map<string, SourceCellDto>,
  rows: MigrationBatchRows,
  issues: string[],
) {
  const box = bounds(region.range);

  const prefix = sheet.name + ' ' + region.range;
  delete region.issue;
  if (region.excluded) {
    for (const rec of region.records) {
      delete rec.rowNumber;
      delete rec.issue;
      for (const f of rec.fields) {
        f.status = 'excluded';
        delete f.normalized;
        delete f.code;
        delete f.message;
      }
    }
    for (const c of sheet.cells.filter((c) => intersects(box, c)))
      c.status = 'excluded';
    return;
  }
  region.target ??= inferTarget(region);
  const target = planTarget(region);
  if (
    region.needsApproval ||
    !target ||
    !region.records.length ||
    region.layout === 'unknown' ||
    (!region.confirmed && (sheet.degraded || region.reasons.length))
  ) {
    const reasons = region.reasons.join('+');
    region.issue = region.needsApproval
      ? '请核对建议的区域、读取方向和台账'
      : sheet.degraded
        ? '模型不可用，请人工核对区域'
        : reasons.includes('search_exhausted')
          ? '布局搜索达到上限，请手动划区'
          : reasons.includes('partition_veto')
            ? '多个分区结果冲突，请核对边界'
            : /repeated_header|unread_label|no_records/.test(reasons)
              ? '表头重复或记录不完整，请拆分或调整范围'
              : messages.structure;
    issues.push(prefix + ' ' + region.issue);
  }
  const active = region.records
    .filter((r) => !r.excluded)
    .flatMap((r) => r.fields.filter((f) => !f.excluded));
  const used = frequencies(active.map(valueRef));
  const labels = new Set(active.flatMap((f) => f.labels));
  const competingUse =
    /房东|整租|收款|收费|账单|费用|应收|实收|业主|押金余额|代收|汇总|拿房|采购/;
  const leaseScope =
    (region.layout === 'row' || region.layout === 'column') &&
    !region.issue &&
    target?.key === 'leases' &&
    !competingUse.test(sheet.name) &&
    !sheet.cells.some(
      (c) => intersects(box, c) && competingUse.test(c.display),
    );
  for (const rec of region.records) {
    delete rec.issue;
    delete rec.rowNumber;
    const row: Record<string, string | number> = {};
    const fees: { name: string; amount: number }[] = [];
    const keys = target
      ? suggestFields(
          '',
          rec.fields.map((f) => leaf(f.label)),
          target,
        )
      : [];
    rec.fields.forEach((f, i) => {
      f.selected =
        f.field ||
        keys[i] ||
        (f.semantic?.approved &&
        f.semantic.target === target?.key &&
        (region.layout === 'row' || region.layout === 'column') &&
        f.labels.length === 1 &&
        !region.issue
          ? f.semantic.key
          : undefined) ||
        (target?.key === 'leases' && f.accepted && shared.has(f.accepted)
          ? f.accepted
          : undefined);
    });
    const counts = frequencies(
      rec.fields.filter((f) => !f.excluded).map((f) => f.selected ?? ''),
    );
    // 同条已验证的住户、房号和租赁专用列可以补充单层表头的主体证据。
    const validSiblings = rec.fields.filter(
      (f) =>
        !f.excluded &&
        !f.field &&
        !f.source &&
        f.accepted === f.selected &&
        f.candidates.length === 1 &&
        f.candidates[0] === f.ref &&
        used.get(f.ref) === 1 &&
        counts.get(f.selected ?? '') === 1 &&
        byRef.has(f.ref) &&
        !labels.has(f.ref) &&
        !byRef.get(f.ref)?.hidden &&
        !byRef.get(f.ref)?.formula &&
        f.labels.every(
          (ref) =>
            byRef.has(ref) &&
            !byRef.get(ref)?.hidden &&
            !byRef.get(ref)?.formula,
        ),
    );
    const residentLease =
      leaseScope &&
      validSiblings.some((f) => f.selected === 'roomNo') &&
      validSiblings.some((f) => f.selected === 'tenantName') &&
      validSiblings.some(
        (f) =>
          f.accepted === 'depositAmount' &&
          /^(房租押金|租赁押金)$/.test(leaf(f.label)),
      );
    for (const f of rec.fields) {
      delete f.code;
      delete f.message;
      delete f.normalized;
      if (
        f.semantic &&
        f.semantic.target === target?.key &&
        f.semantic.score >= 0.8 &&
        f.semantic.margin >= 0.055 &&
        !f.selected
      )
        f.suggestion = f.semantic.key;
      const sources = f.labels.flatMap((ref) => byRef.get(ref) ?? []);
      const cell = byRef.get(valueRef(f));
      for (const l of sources) l.status = 'header';
      if (rec.excluded || f.excluded) {
        f.status = 'excluded';
        if (cell && !used.has(cell.ref) && !labels.has(cell.ref))
          cell.status = 'excluded';
        continue;
      }
      const repeated =
        !!cell &&
        (((used.get(cell.ref) ?? 0) > 1 &&
          !(
            region.layout === 'unpivot' &&
            f.accepted === 'roomNo' &&
            f.selected === 'roomNo'
          )) ||
          labels.has(cell.ref) ||
          (f.selected !== 'monthlyFee' &&
            (counts.get(f.selected ?? '') ?? 0) > 1));
      const result = verify(
        f,
        cell,
        sources,
        region,
        target,
        repeated,
        residentLease,
        sheet.date1904,
      );
      if (result.code) {
        f.code = result.code;
        f.message =
          result.code === 'outlier'
            ? cell?.display + ' · ' + messages.outlier
            : messages[result.code];
        f.status = ['duplicate', 'invalid', 'formula'].includes(result.code)
          ? 'blocked'
          : 'review_required';
        if (!region.issue)
          issues.push(
            sheet.name +
              ' ' +
              f.labels.join('/') +
              ' → ' +
              (valueRef(f) || f.candidates.join('/')) +
              ' ' +
              f.message,
          );
      } else if (f.selected && result.value !== undefined) {
        if (f.selected === 'monthlyFee')
          fees.push({
            name: leaf(f.label).replace(/^月费[:：]/, ''),
            amount: Number(result.value),
          });
        else row[f.selected] = result.value;
        f.normalized = String(result.value);
        f.status = f.field || f.source ? 'user_confirmed' : 'auto_accepted';
      }
      if (cell && !labels.has(cell.ref)) cell.status = f.status ?? 'unresolved';
    }
    if (rec.excluded || !target || region.issue) continue;
    for (const [key, text] of Object.entries(rec.supplements ?? {})) {
      const column = target.columns.find((c) => c.field === key);
      const value =
        column && normalize({ raw: text, display: text }, column, text, false);
      if (value === undefined || counts.has(key)) {
        rec.issue = '补录字段重复或格式无效：' + (column?.header ?? key);
        issues.push(prefix + ' ' + rec.id + ' ' + rec.issue);
      } else row[key] = value;
    }
    if (fees.length && !monthlyFeesSchema.safeParse(fees).success) {
      rec.issue = '自定义月费名称无效或重复';
      issues.push(prefix + ' ' + rec.id + ' ' + rec.issue);
    }
    if (region.layout === 'combined') {
      const extra: Record<string, string | number> = {};
      for (const column of roomExtras) {
        if (column.field in row) {
          extra[column.field] = row[column.field];
          delete row[column.field];
        }
      }
      if (
        !row.roomNo ||
        !Object.keys(extra).length ||
        rows.rooms!.length >= MAX_IMPORT_ROWS
      ) {
        rec.issue = '合表须有房号和独立房间字段，且不能超过台账行数';
        issues.push(prefix + ' ' + rec.issue);
      } else
        rows.rooms!.push({
          rowNumber: rows.rooms!.length + 2,
          roomNo: String(row.roomNo),
          ...extra,
        });
    }
    const list = rows[target.key]!;
    if (list.length >= MAX_IMPORT_ROWS) {
      rec.issue = '台账超过行数限制，请拆分';
      issues.push(prefix + ' ' + rec.issue);
      continue;
    }
    if (!Object.keys(row).length && rec.fields.every((f) => f.excluded)) {
      rec.issue = '请明确排除整条空记录';
      issues.push(prefix + ' ' + rec.issue);
      continue;
    }
    rec.rowNumber = list.length + 2;
    list.push({
      rowNumber: rec.rowNumber,
      ...row,
      ...(fees.length ? { monthlyFees: fees } : {}),
    });
  }
}

/** 每次由原始来源图及有效操作重建草稿，任何未解释格或未决风险都阻止整批提交。 */
export function decideReview(smart: SmartReviewDto) {
  const rows: MigrationBatchRows = {
    apartments: [],
    rooms: [],
    leases: [],
    openingBills: [],
  };
  const issues: string[] = [];
  for (const sheet of smart.sheets) {
    const byRef = new Map(sheet.cells.map((c) => [c.ref, c]));
    const excluded = new Set(sheet.excluded);
    for (const c of sheet.cells)
      c.status =
        !c.formula && (c.raw == null || c.raw === '')
          ? 'structure'
          : 'unresolved';
    for (const region of sheet.regions)
      project(sheet, region, byRef, rows, issues);
    for (const c of sheet.cells)
      if (c.status === 'unresolved') {
        if (excluded.has(c.ref)) c.status = 'excluded';
        else
          issues.push(
            sheet.name + ' ' + c.ref + ' 未解释，请调整区域或明确排除',
          );
      }
  }
  if (rows.apartments.length > 1) {
    issues.push('文件包含多个公寓，请拆分或排除多余记录');
    rows.apartments = [];
  }
  const codes = new Set(
    Object.values(rows).flatMap((list: { apartmentCode?: string }[]) =>
      list.map((r) => r.apartmentCode?.trim().toLowerCase()).filter(Boolean),
    ),
  );
  if (codes.size > 1) {
    issues.push('公寓编号冲突，请核对来源');
    return {
      rows: { apartments: [], rooms: [], leases: [], openingBills: [] },
      issues,
    };
  }
  return { rows, issues };
}
