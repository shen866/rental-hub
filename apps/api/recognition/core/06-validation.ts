/** @file 阶段⑥。规范化字段值，检测重复、缺失和异常，生成带来源坐标的业务草稿。 */

import type {
  CellValue,
  FieldKey,
  SourceField,
  SourceRecord,
  Mapping,
  Draft,
  FieldIssue,
} from './types.ts';
import type { ReviewBatch } from './domain.ts';
import { fields } from './fields.ts';
import { XLSX, occupied } from './01-workbook.ts';

const ssf = XLSX.SSF as {
  is_date: (format: string) => boolean;
  parse_date_code: (
    serial: number,
  ) => { y: number; m: number; d: number } | null;
};
const numberValue = (v: CellValue['raw']) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = String(v ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/^[¥￥]\s*/u, '')
    .replace(/\s*元$/u, '');
  if (!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/u.test(t)) return null;
  const n = Number(t.replace(/,/gu, ''));
  return Number.isFinite(n) ? n : null;
};

function dateValue(cell: {
  /** 待转换的日期文本或 Excel 数字序列值。 */
  raw: CellValue['raw'];
  /** 数值仅在原格格式表示日期时按日期序列解析。 */
  format?: string | null;
}): string | null {
  if (typeof cell.raw === 'number' && ssf.is_date(cell.format ?? '')) {
    const d = ssf.parse_date_code(cell.raw);
    if (!d) return null;
    return dateValue({ raw: [d.y, d.m, d.d].join('-') });
  }

  const m = String(cell.raw ?? '')
    .trim()
    .match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/u);
  if (!m) return null;
  const out = m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');

  // 按 UTC 回读年月日，拒绝被日期库自动顺延的无效日期。
  const d = new Date(out + 'T00:00:00Z');
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === out ? out : null;
}

function normalize(
  key: FieldKey,
  c: CellValue,
  context: {
    /** 工作簿使用 1904 日期制时为真，未归一化的数字日期需要人工复核。 */
    date1904?: boolean;
  } = {},
) {
  if (!occupied(c) || c.type === 'e') return null;
  const kind = fields[key].kind;
  if (kind === 'amount') {
    const n = numberValue(c.raw);
    return n !== null && n >= 0 ? n : null;
  }
  if (kind === 'date') {
    // 1904 日期系统的序列值在读入时还未归一化，不猜偏移。
    if (context.date1904 && typeof c.raw === 'number') return null;
    return dateValue(c);
  }
  if (kind === 'text' && c.type !== 's') return null;

  // 房号使用显示文本保留前导零，普通文本使用原值。
  return String(kind === 'id' ? c.display : c.raw).trim() || null;
}

/** 仅检查候选值能否转换，最终校验仍需考虑公式、日期系统及重复字段。 */
export function plausible(key: FieldKey | undefined, c: CellValue) {
  return !key || normalize(key, c) !== null;
}

/** 每条记录单独累积有效值与来源，重复字段的撤销不会影响其他记录。 */
class DraftBuilder {
  /** 提供记录标识与日期制的来源记录，不跨记录共享构建状态。 */
  private readonly record: SourceRecord;
  /** 本记录当前接受的规范值，出现重复业务键时撤销。 */
  private readonly used: Draft['fields'] = {};
  /** 与已填值同步维护的工作表、坐标与匹配依据。 */
  private readonly sources: Draft['sources'] = {};
  /** 本条记录累计的字段校验和必填检查问题。 */
  private readonly issues: FieldIssue[] = [];
  /** 已经发生冲突的业务键，防止第三个同名字段重新写入。 */
  private readonly duplicates = new Set<FieldKey>();

  /** 开始构建一条来源记录的草稿，初始字段、来源和问题均为空。 */
  constructor(record: SourceRecord) {
    this.record = record;
  }

  /** 校验一个来源字段及其对应映射。match 为 null 时记录未映射问题，已排除的字段跳过。 */
  add(f: SourceField, match: Mapping | null) {
    const { issues } = this;
    if (f.exclusion) return;
    if (f.hidden) {
      issues.push({ code: 'hidden_source', label: f.label, ref: f.valueRef });
      return;
    }
    if (!match) {
      issues.push({
        code: f.reason ?? 'unmapped_field',
        label: f.label,
        ref: f.valueRef,
        refs: f.labelRefs,
      });

      return;
    }

    const { key, mapping } = match;
    if (f.status !== 'selected') {
      issues.push({
        code: f.status === 'blank' ? 'blank' : 'uncertain_pair',
        field: key,
        refs: f.labelRefs,
      });

      return;
    }
    if (f.formula) {
      issues.push({
        code: 'formula_requires_review',
        field: key,
        ref: f.valueRef,
      });
      return;
    }

    const value = normalize(
      key,
      { raw: f.raw, type: f.cellType, display: f.display!, format: f.format },
      { date1904: this.record.date1904 },
    );
    if (value === null) {
      issues.push({ code: 'invalid_value', field: key, ref: f.valueRef });
      return;
    }

    this.store(key, value, f, mapping);
  }

  /** 同时登记规范值与原格来源，发现重复键时一并撤销两者。 */
  private store(
    key: FieldKey,
    value: string | number,
    f: SourceField,
    mapping: string,
  ) {
    const { used, sources, duplicates, issues } = this;

    // 第二次出现时撤销首个值，后续同名字段也不得重新填入。
    if (duplicates.has(key)) return;
    if (Object.hasOwn(used, key)) {
      delete used[key];
      delete sources[key];
      duplicates.add(key);
      issues.push({ code: 'duplicate_field', field: key });
      return;
    }

    used[key] = value;
    sources[key] = {
      sheet: f.sheet,
      valueRef: f.valueRef!,
      labelRefs: f.labelRefs,
      mapping,
    };
  }

  /** 所有字段完成去重后，再判断记录类型并检查合同必填项。 */
  finish(): Draft {
    const { record, used, sources, issues } = this;
    const recordKind =
      Object.hasOwn(used, 'rentAmount') || Object.hasOwn(used, 'startDate')
        ? 'lease_candidate'
        : 'unclassified';

    const leaseRequired: FieldKey[] = [
      'roomNo',
      'startDate',
      'rentAmount',
      'waterBaseline',
      'powerBaseline',
    ];
    if (recordKind === 'lease_candidate') {
      for (const key of leaseRequired) {
        if (!Object.hasOwn(used, key))
          issues.push({ code: 'missing_lease_field', field: key });
      }
    }

    return {
      sourceRecordId: record.id,
      recordKind,
      fields: used,
      sources,
      matchedRoomId: null,
      issues,
    };
  }
}

export function validateRecord(
  record: SourceRecord,
  mappings: (Mapping | null)[],
): Draft {
  const builder = new DraftBuilder(record);
  record.fields.forEach((field, i) => builder.add(field, mappings[i]));
  return builder.finish();
}

/** 在同一区域同一数值字段内检查离群值，仅提示，不修改原值。 */
export function flagOutliers(batch: ReviewBatch) {
  const groups = new Map<
    string,
    {
      /** 离群时接收提示的原草稿，保留原始业务值。 */
      draft: Draft;
      /** 同一区域内分组统计的金额字段。 */
      key: FieldKey;
      /** 经过规范化、用于计算中位数和偏差的金额。 */
      value: number;
    }[]
  >();

  for (const { record, draft } of batch) {
    for (const [name, value] of Object.entries(draft.fields)) {
      const key = name as FieldKey;
      if (typeof value !== 'number' || fields[key].kind !== 'amount') continue;
      const id = JSON.stringify([record.regionId, key]);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id)!.push({ draft, key, value });
    }
  }

  const median = (xs: number[]) => {
    xs.sort((a, b) => a - b);
    return (
      (xs[Math.floor(xs.length / 2)] + xs[Math.floor((xs.length - 1) / 2)]) / 2
    );
  };

  for (const rows of groups.values()) {
    if (rows.length < 4) continue;
    const mid = median(rows.map((r) => r.value));

    // MAD 是各值到中位数的绝对偏差的中位数。再设相对下限，避免 MAD 为零时放大小波动。
    const mad = median(rows.map((r) => Math.abs(r.value - mid)));

    for (const { draft, key, value } of rows) {
      if (Math.abs(value - mid) > Math.max(5 * mad, Math.abs(mid) * 0.5))
        draft.issues.push({
          code: 'statistical_outlier',
          field: key,
          ref: draft.sources[key]?.valueRef,
        });
    }
  }
}
