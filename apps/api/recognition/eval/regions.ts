/** 核对冻结工作簿的切线、记录归属、来源和字段真值。 */
import { createHash } from 'node:crypto';
import type { Range } from 'xlsx';
import { XLSX, readWorkbook } from '../core/01-workbook.ts';
import { splitWithPolicy, type Boundary } from '../core/02-regions.ts';
import { RegionPlanner } from '../core/region-plans.ts';
import { createPipeline } from '../core/pipeline.ts';
import { type createBge } from '../core/bge.ts';
import { assess } from './score.ts';
import { acceptanceBook } from '../data/workbooks.ts';

import type { Cell, Report, Sheet } from '../core/types.ts';
import { families, render, type Sample, type Split } from '../data/regions.ts';
import { decide, type Model } from '../train/02-regions/model.ts';

const sha = (data: string | Buffer) =>
  createHash('sha256').update(data).digest('hex');
const range = XLSX.utils.encode_range.bind(XLSX.utils);
export const parse = (sample: Sample) =>
  readWorkbook(
    XLSX.read(sample.bytes, {
      type: 'buffer',
      cellNF: true,
      cellStyles: true,
      sheetStubs: true,
    }),
  )[0];
const contains = (b: Range, p: Range['s']) =>
  p.r >= b.s.r && p.r <= b.e.r && p.c >= b.s.c && p.c <= b.e.c;

/** 正例必须分离不同真值区域，且不能把同一真值区域的单元格分到两边。 */
export function separates(cut: Boundary, boxes: Range[]) {
  const touches = (cells: Cell[], box: Range) =>
    cells.some((c) => contains(box, c.box.s));
  return boxes.every(
    (box) => !(touches(cut.before, box) && touches(cut.after, box)),
  );
}

/** 对平移、转置和数值变化不敏感的结构指纹，用于检测分组污染。 */
export function signature(sheet: Sheet) {
  const cells = [...sheet.cells.values()].filter((c) => c.raw !== null);
  const normalized = (a: 'r' | 'c', b: 'r' | 'c') => {
    const r = Math.min(...cells.map((c) => c.box.s[a]));
    const col = Math.min(...cells.map((c) => c.box.s[b]));
    return cells
      .map(({ box }) =>
        [box.s[a] - r, box.s[b] - col, box.e[a] - r, box.e[b] - col].join(','),
      )
      .sort()
      .join(';');
  };
  return sha([normalized('r', 'c'), normalized('c', 'r')].sort()[0]);
}

/** 每个工作簿都从 XLSX 字节回读核对，避免用提取结果反推标注。 */
export function* load(split: Split, seen: Map<string, Split>) {
  for (const family of families(split)) {
    for (let i = 0; i < 20; i++) {
      const sample = render(family, i);
      const sheet = parse(sample);
      const hash = signature(sheet);
      if (seen.has(hash) && seen.get(hash) !== split)
        throw Error(
          '跨组结构重复：' + sample.family + '/' + i + ' ' + seen.get(hash),
        );
      seen.set(hash, split);
      for (const m of sample.marks) {
        if (!sheet.cells.has(m.label)) throw Error('标签丢失');
        if (m.action === 'confirm') {
          if (
            !m.refs.every(
              (ref) => typeof sheet.cells.get(ref)?.raw === 'number',
            )
          )
            throw Error('争议候选丢失');
        } else if ((sheet.cells.get(m.refs[0])?.raw ?? null) !== m.value)
          throw Error('回读不一致');
      }
      yield { sample, sheet };
    }
  }
}

/** 按标签格和取值格对齐，避免把区域 ID 的变化误计成所有字段消失。 */
export function compare(sample: Sample, report: Report) {
  const { marks, boxes } = sample;
  const expected = boxes.map((box) => range(box));
  const actual = report.regions.map((r) => r.range);
  const detected = actual.map((ref) => XLSX.utils.decode_range(ref));
  const parts = boxes.map((box) =>
    detected.map((area) =>
      marks.some((m) =>
        [m.label, ...m.refs].some((ref) => {
          const p = XLSX.utils.decode_cell(ref);
          return contains(box, p) && contains(area, p);
        }),
      ),
    ),
  );
  const hits = actual.filter((r) => expected.includes(r)).length;
  const counts = {
    records: 0,
    complete: 0,
    fragmented: 0,
    intactFields: 0,
    books: 1,
    regions: expected.length,
    predicted: actual.length,
    hits,
    exact: Number(hits === expected.length && actual.length === hits),
    over: parts.filter((row) => row.filter(Boolean).length > 1).length,
    under: detected.filter((_, i) => parts.filter((row) => row[i]).length > 1)
      .length,
    auto: 0,
    filled: 0,
    correct: 0,
    wrong: 0,
    missing: 0,
    autoReview: 0,
    blocked: 0,
    confirm: 0,
    recalled: 0,
    bypass: 0,
    exclude: 0,
    excluded: 0,
    falseExclusion: 0,
    reviews: 0,
    operations: 0,
    regionReviews: new Set(report.issues.map((i) => i.regionId)).size,
  };
  const operations = new Set<string>();
  const byId = new Map(
    report.drafts.map((draft) => [draft.sourceRecordId, draft]),
  );
  const sources = report.records.flatMap((record) =>
    record.fields.map((field) => {
      if (['confirm', 'suggest', 'invalid'].includes(field.risk ?? '')) {
        counts.reviews++;
        operations.add(
          (field.status === 'review' ? field.pairId : field.mappingId) ??
            record.id + ':' + field.labelRefs.join(),
        );
      }
      return { field, draft: byId.get(record.id)! };
    }),
  );
  counts.operations = operations.size + counts.regionReviews;
  const outputs = report.drafts.flatMap((draft) =>
    Object.entries(draft.sources).map(([key, origin]) => ({
      id: draft.sourceRecordId,
      key,
      origin,
      value: draft.fields[key as keyof typeof draft.fields],
    })),
  );
  counts.filled = outputs.length;

  const aligned = marks.map((m) =>
    outputs.find(
      (o) =>
        o.origin.labelRefs.includes(m.label) &&
        m.refs.includes(o.origin.valueRef) &&
        o.origin.sheet === '合成登记',
    ),
  );
  const used = new Set<(typeof outputs)[number]>();
  const outcomes = marks.map((m, i) => {
    const out = aligned[i];
    const source = sources.find(
      ({ field: f }) =>
        f.labelRefs.includes(m.label) &&
        (f.valueRef
          ? m.refs.includes(f.valueRef)
          : f.candidates?.some((c) => m.refs.includes(c.id))),
    );
    const field = source?.field;
    if (field?.exclusion && m.action !== 'exclude') counts.falseExclusion++;
    if (m.action === 'confirm') {
      counts.confirm++;
      if (out) counts.bypass++;
      const options =
        field?.candidates?.filter((c) => c.eligible).map((c) => c.id) ?? [];
      if (
        !out &&
        field?.reason === 'ambiguous_candidates' &&
        field.status === 'review' &&
        options.length === m.refs.length &&
        m.refs.every((r) => options.includes(r)) &&
        source?.draft.issues.some(
          (e) => e.field === m.key && e.refs?.includes(m.label),
        )
      ) {
        counts.recalled++;
        return 'recalled';
      }
      return out ? 'bypass' : 'unrecalled';
    }
    if (m.action === 'exclude') {
      counts.exclude++;
      if (!out && field?.exclusion) counts.excluded++;
      return out ? 'wrong' : field?.exclusion ? 'excluded' : 'unresolved';
    }
    if (m.action === 'blank') return out ? 'wrong' : 'blank';
    counts.auto++;
    if (out) {
      // 多条不同原始记录合并进同一草稿时，即使金额和格子都一致也不能算填对。
      const mixed = aligned.some(
        (other, j) => other?.id === out.id && m.record !== marks[j].record,
      );
      if (
        out.key === m.key &&
        out.value === m.value &&
        !mixed &&
        !used.has(out)
      ) {
        used.add(out);
        counts.correct++;
        return 'correct';
      }
      return 'wrong';
    }
    if (field?.risk && ['invalid', 'suggest', 'confirm'].includes(field.risk)) {
      counts.autoReview++;
      return 'review';
    }
    if (
      report.regions.some(
        (r, j) =>
          r.kind === 'unknown' &&
          contains(detected[j], XLSX.utils.decode_cell(m.refs[0])),
      )
    ) {
      counts.blocked++;
      return 'regionReview';
    }
    counts.missing++;
    return 'missing';
  });
  const wrong = outputs.filter((out) => !used.has(out));
  counts.wrong = wrong.length;
  // 单独检查业务记录完整性，不能把散落在多个草稿的值当成完整合同。
  const records = [...new Set(marks.map((m) => m.record))].map((record) => {
    const indices = marks.flatMap((m, i) =>
      m.record === record && m.action === 'auto' ? [i] : [],
    );
    const ids = new Set(
      indices.flatMap((i) => (aligned[i] ? [aligned[i].id] : [])),
    );
    const complete =
      ids.size === 1 && indices.every((i) => outcomes[i] === 'correct');
    counts.records++;
    if (ids.size > 1) counts.fragmented++;
    if (complete) {
      counts.complete++;
      counts.intactFields += indices.length;
    }
    return { record, drafts: [...ids], complete };
  });
  return { counts, expected, actual, outcomes, wrong, records };
}

/** 本次工作簿的边界、字段与复核计数。 */
type Counts = ReturnType<typeof compare>['counts'];

/** 逐项求和，分母保留未产生候选或记录的工作簿。 */
export function sum(values: Counts[]) {
  const total = { ...values[0] };
  for (const key of Object.keys(total) as (keyof Counts)[])
    total[key] = values.reduce((n, c) => n + c[key], 0);
  return total;
}

/** 两组在同一方法中执行，B0 采用规则首选，M2 仅拥有对该切线的否决权。 */
export async function evaluateBook(
  sample: Sample,
  resolver: Awaited<ReturnType<typeof createBge>>,
  model?: Model,
  threshold = 0,
  expand = false,
  combine = false,
  observe?: (
    sheet: Sheet,
    report: Report,
    planning?: ReturnType<RegionPlanner['select']>['stats'],
  ) => void,
) {
  const trace: {
    /** 原始切线仅在推理结束后与真值对照，避免将评分混入计时。 */
    cut: Boundary;
    /** 候选所在区域与两侧来源标识。 */
    id: string;
    /** 当前递归层数，最外层从 0 开始。 */
    depth: number;
    /** 规则组保留优先级，模型组保留概率，两者量纲不同。 */
    score: number;
    /** 本轮是否接受切线。 */
    accepted: boolean;
  }[] = [];
  let planning: ReturnType<RegionPlanner['select']>['stats'] | undefined;
  let splitMs = 0;
  const pipeline = createPipeline({
    splitRegions(sheet) {
      const start = performance.now();
      let areas = splitWithPolicy(
        sheet,
        (cut, area, depth) => {
          const { score, accepted } = model
            ? decide(cut, model, threshold)
            : { score: cut.score, accepted: true };
          const id =
            range(area.box) +
            '/' +
            cut.before.at(-1)!.ref +
            '/' +
            cut.after[0].ref;
          trace.push({ cut, id, depth, score, accepted });
          return accepted;
        },
        expand,
      );
      if (combine && model) {
        const planner = new RegionPlanner(sheet, (cut) =>
          decide(cut, model, threshold),
        );
        const uncertainty = trace.reduce(
          (n, c) => n + (c.accepted ? 1 - c.score : 0),
          0,
        );
        const { plan, stats } = planner.select(areas, uncertainty);
        planning = stats;
        if (plan) {
          areas = plan.areas;
          trace.length = 0;
          for (const { cut, area, depth, score } of plan.choices) {
            const id =
              range(area.box) +
              '/' +
              cut.before.at(-1)!.ref +
              '/' +
              cut.after[0].ref;
            trace.push({ cut, id, depth, score, accepted: true });
          }
        }
      }
      splitMs = performance.now() - start;
      return areas;
    },
  });
  const cpu = process.cpuUsage();
  const start = performance.now();
  const sheet = parse(sample);
  const report = await pipeline.extract([sheet], { resolver });
  const totalMs = performance.now() - start;
  const { user, system } = process.cpuUsage(cpu);
  const cuts = trace.map(({ cut, ...entry }) => ({
    ...entry,
    valid: separates(cut, sample.boxes),
    reason: !model
      ? 'rule_top'
      : entry.accepted
        ? 'accepted'
        : 'below_threshold',
  }));
  const result = compare(sample, report);
  // 同一次推理供风险策略作前后对照，回调不接收标注或评分。
  observe?.(sheet, report, planning);
  const failure = result.counts.over
    ? 'over_split'
    : result.counts.under
      ? cuts.some((c) => c.valid && !c.accepted)
        ? 'rejected_cut'
        : 'no_cut_candidate'
      : null;
  return {
    ...result,
    cuts,
    planning,
    failure,
    splitMs,
    totalMs,
    cpuMs: (user + system) / 1000,
  };
}

/** 固定旧验收工作簿和下游流程，按调用方指定的模型及候选策略重跑。 */
export async function regressionRun(
  resolver: Awaited<ReturnType<typeof createBge>>,
  model?: Model,
  threshold = 0,
  expand = false,
) {
  const { book, truth } = acceptanceBook();
  const bytes = XLSX.write(book, {
    type: 'buffer',
    bookType: 'xlsx',
  }) as Buffer;
  const pipeline = createPipeline(
    model
      ? {
          splitRegions: (sheet) =>
            splitWithPolicy(
              sheet,
              (cut) => decide(cut, model, threshold).accepted,
              expand,
            ),
        }
      : {},
  );
  const sheets = readWorkbook(
    XLSX.read(bytes, {
      type: 'buffer',
      cellNF: true,
      cellStyles: true,
      sheetStubs: true,
    }),
  );
  const report = await pipeline.extract(sheets, { resolver });
  const { summary, failures } = assess(report, truth, sheets.length);
  return { summary, failures, regions: report.regions.map((r) => r.id) };
}
