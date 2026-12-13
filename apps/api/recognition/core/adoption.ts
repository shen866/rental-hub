/** @file 独立自动采用决策。保留识别报告供核对，仅输出允许自动采用的字段及明确的复核任务。 */
import { XLSX, occupied } from './01-workbook.ts';
import { alias } from './fields.ts';
import { plausible } from './06-validation.ts';
import type { FieldKey, Origin, Report, Sheet, Value } from './types.ts';

/** 仅依赖切分器的可观察状态，不读取样本身份、真值或评分。 */
export interface StructureRisk {
  /** 最完整的组合被模型否决，现有输出来自回退。 */
  vetoed: boolean;
  /** 搜索预算不足，未完成组合选择。 */
  exhausted: boolean;
}

/** 允许自动采用的最小单位。没有通过检查的字段不得从原始草稿补入。 */
export interface Adoption {
  /** 识别器给出的记录 ID，连同工作表与来源位置定位一项输出。 */
  record: string;
  /** 已经映射并通过校验的字段。 */
  key: FieldKey;
  /** 草稿中的规范值，保留 0 和房号的前导零。 */
  value: Value;
  /** 原标签、值格及工作表，供用户按原位置回查。 */
  origin: Origin;
}

/** 区域复核暂停整块。字段复核必须指出标签和相关值格，不能用任意警告替代。 */
export interface Review {
  /** 原始工作表。 */
  sheet: string;
  /** 所属区域的 A1 范围。 */
  range: string;
  /** 复核影响范围。 */
  scope: 'region' | 'field' | 'cell';
  /** 触发原因码。 */
  reason: string;
  /** 需要核对的表头或表单标签。 */
  labels: string[];
  /** 需要检查的来源格或备选格，按坐标去重，不按值去重。 */
  refs: string[];
}

/** 单张表的放行清单和用户待办。原始草稿只作证据，永远不作为放行清单。 */
export interface Decision {
  /** 明确禁用写入，本实验只生成预览数据。 */
  writeEnabled: false;
  /** 唯一可进入自动采用路径的字段。 */
  accepted: Adoption[];
  /** 即使没有任何草稿也保留结构或来源问题。 */
  reviews: Review[];
}

/** 前后两组共享同一份提取结果，增强模式只能撤回原预览的自动项。 */
export class AdoptionPolicy {
  /** 仅复现原预览中的 auto 标记，供配对评测。 */
  preview(sheet: Sheet, report: Report) {
    return this.project(sheet, report);
  }

  /** 强制要求传入结构状态，缺失时禁止降级到原预览。 */
  decide(sheet: Sheet, report: Report, risk: StructureRisk) {
    if (!risk) throw Error('缺少结构风险状态');
    return this.project(sheet, report, risk);
  }

  private project(
    sheet: Sheet,
    report: Report,
    risk?: StructureRisk,
  ): Decision {
    const accepted: Adoption[] = [];
    const reviews: Review[] = [];
    const drafts = new Map(report.drafts.map((d) => [d.sourceRecordId, d]));
    const cells = [...sheet.cells.values()].filter(
      (c) => occupied(c) || c.formula,
    );
    const byRef = new Map(cells.map((c) => [c.ref, c]));
    const covered = new Set<string>();

    for (const region of report.regions.filter((r) => r.sheet === sheet.name)) {
      const { range } = region;
      const box = XLSX.utils.decode_range(range);
      const records = report.records.filter((r) => r.regionId === region.id);
      const fields = records.flatMap((r) => r.fields);
      const labels = new Set(fields.flatMap((f) => f.labelRefs));
      const used = new Set(fields.map((f) => f.valueRef));
      const reasons = new Set<string>();
      const inside = cells.filter(
        ({ box: b }) =>
          b.s.r >= box.s.r &&
          b.e.r <= box.e.r &&
          b.s.c >= box.s.c &&
          b.e.c <= box.e.c,
      );
      for (const cell of inside) covered.add(cell.ref);

      if (
        region.kind === 'unknown' ||
        report.issues.some((i) => i.regionId === region.id)
      )
        reasons.add('unknown_region');

      if (risk) {
        // 当前切分摘要没有被否决的局部范围，不能证明同一张表中其余分区安全。
        if (risk.exhausted) reasons.add('search_exhausted');
        if (risk.vetoed) reasons.add('partition_veto');
        if (!records.length) reasons.add('no_records');
        const keys = new Set<FieldKey>();
        for (const cell of inside) {
          const key = alias(cell.display);
          if (!key) continue;
          if (keys.has(key)) reasons.add('repeated_header');
          keys.add(key);
          if (!labels.has(cell.ref)) reasons.add('unread_label');
        }
      }

      if (reasons.size) {
        reviews.push({
          sheet: sheet.name,
          range,
          scope: 'region',
          reason: [...reasons].join('+'),
          labels: [...labels],
          refs: [],
        });
        if (risk) continue;
      }

      for (const record of records) {
        const draft = drafts.get(record.id);
        if (!draft) throw Error('缺少对应草稿 ' + record.id);
        for (const f of record.fields) {
          if (f.risk === 'excluded') continue;
          const key = (Object.keys(draft.sources) as FieldKey[]).find((k) => {
            const source = draft.sources[k]!;
            return (
              source.sheet === sheet.name &&
              source.valueRef === f.valueRef &&
              source.labelRefs.some((label) => f.labelRefs.includes(label))
            );
          });
          const refs = new Set(f.valueRef ? [f.valueRef] : []);
          const business = key ?? alias(f.label);
          for (const candidate of f.candidates ?? []) {
            const cell = byRef.get(candidate.id);
            if (!cell || candidate.missing || candidate.hasFormula) continue;
            // 有间隔的备选值仍可能属于该标签。不能因距离不同或两个值相等就自动选定。
            // 原预览在待选字段上展示所有非空候选，即使控件暂不允许点选。
            if (risk ? plausible(business, cell) : f.status === 'review')
              refs.add(candidate.id);
          }
          const ambiguous =
            risk && f.selection !== 'user' && f.candidates && refs.size > 1;
          if (
            f.risk !== 'auto' ||
            ambiguous ||
            !key ||
            !f.valueRef ||
            !byRef.has(f.valueRef)
          ) {
            reviews.push({
              sheet: sheet.name,
              range,
              scope: 'field',
              labels: f.labelRefs,
              refs: [...refs],
              reason: ambiguous
                ? 'multiple_sources'
                : (f.reason ?? f.risk ?? 'unresolved'),
            });
            continue;
          }
          const origin = draft.sources[key]!;
          accepted.push({
            record: record.id,
            key,
            value: draft.fields[key]!,
            origin,
          });
        }
      }

      // 反查读取器遗漏的值格。标题、分组表头和合并说明不作为普通值格提示。
      if (risk)
        for (const c of inside) {
          if (labels.has(c.ref) || used.has(c.ref) || c.ref.includes(':'))
            continue;
          if (reviews.some((i) => i.refs.includes(c.ref))) continue;
          const line = region.axis === 'row' ? c.box.s.r : c.box.s.c;
          if (
            region.headerLine &&
            line < region.headerLine - 1 &&
            c.type === 's'
          )
            continue;
          reviews.push({
            sheet: sheet.name,
            range,
            scope: 'cell',
            reason: 'unread_value',
            labels: [],
            refs: [c.ref],
          });
        }
    }

    if (risk)
      for (const cell of cells) {
        if (!covered.has(cell.ref))
          reviews.push({
            sheet: sheet.name,
            range: cell.ref,
            scope: 'cell',
            reason: 'outside_regions',
            labels: [],
            refs: [cell.ref],
          });
      }
    return { writeEnabled: false, accepted, reviews };
  }
}
