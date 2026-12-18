/** @file 先锁定千表的结构、字节和真值，再按可独立读取的物理区域评分。无训练和调参入口。 */
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readWorkbook, XLSX } from '../core/01-workbook.ts';
import { createBge } from '../core/bge.ts';
import { formats, register } from '../data/registers.ts';
import { mosaic, scenes } from '../data/mosaic.ts';
import { compose, layouts } from '../data/blind.ts';
import { acceptanceBook } from '../data/workbooks.ts';
import type { Sample, Split } from '../data/regions.ts';
import { challengeInputs, frozenModel } from './cuts.ts';
import { evaluateBook, load, parse, signature, sum } from './regions.ts';

const hash = (data: Buffer | string) =>
  createHash('sha256').update(data).digest('hex');

/** 所有旧组仅参与去重，不参与挑选新表的预测结果。 */
function history() {
  const seen = new Map<string, Split>();
  for (const group of ['train', 'validation', 'regression'] as const)
    for (const _ of load(group, seen)) {
      /* load 逐表校验并登记指纹 */
    }
  const prior = new Set(seen.keys());
  for (const { sheet } of challengeInputs()) prior.add(signature(sheet));
  for (const sheet of readWorkbook(acceptanceBook().book))
    prior.add(signature(sheet));
  return prior;
}

/** 在推理前核验来源和每个业务值，禁止用评分筛选、替换样本。 */
export function validate(sample: Sample) {
  const sheet = parse(sample);
  const refs = new Set<string>();
  for (const m of sample.marks) {
    if (
      !sheet.cells.has(m.label) ||
      m.refs.length < (m.action === 'confirm' ? 2 : 1)
    )
      throw Error('标签或候选缺失 ' + m.label);
    // 争议项没有唯一标准值，每个允许确认的候选都必须实际存在，0 也是合法值。
    for (const ref of m.refs) {
      const raw = sheet.cells.get(ref)?.raw ?? null;
      if (
        refs.has(ref) ||
        (m.action === 'confirm'
          ? raw === null || m.value !== null
          : raw !== m.value)
      )
        throw Error(
          '无效真值 ' + sample.family + '/' + sample.variant + '/' + ref,
        );
      refs.add(ref);
    }
    const inside = sample.boxes.filter((box) =>
      [...m.refs, m.label].every((address) => {
        const { r, c } = XLSX.utils.decode_cell(address);
        return r >= box.s.r && r <= box.e.r && c >= box.s.c && c <= box.e.c;
      }),
    );
    if (inside.length !== 1) throw Error('字段归属不唯一');
  }
  return signature(sheet);
}

/** 各轮只共用去重、坐标校验和计分。新表不得与已登记的历史结构同构。 */
function collect<T extends string>(
  prior: Set<string>,
  names: readonly T[],
  build: (family: T, variant: number) => Sample,
) {
  const seen = new Set<string>();
  const inputs = [];
  let historicalDuplicates = 0;
  let duplicates = 0;
  for (const layout of names) {
    let count = 0;
    for (let variant = 0; count < 100; variant++) {
      if (variant >= 2000) throw Error('可用结构不足 ' + layout);
      const sample = build(layout, variant);
      const shape = validate(sample);
      if (prior.has(shape)) {
        historicalDuplicates++;
        continue;
      }
      if (seen.has(shape)) {
        duplicates++;
        continue;
      }
      seen.add(shape);
      const { bytes, boxes, marks } = sample;
      inputs.push({
        family: layout,
        variant,
        shape,
        xlsx: hash(bytes),
        boxes,
        marks,
      });
      count++;
    }
  }
  const digest = hash(JSON.stringify(inputs));
  return {
    inputs,
    digest,
    prior: prior.size,
    unique: seen.size,
    historicalDuplicates,
    duplicates,
  };
}

/** 前两轮对照组合评分实验的固定预测。第三轮只登记输入，不按表现挑选样本。 */
export const batches = [
  {
    name: 'regression-v1',
    families: layouts,
    input: '82c68586a646207361c1c2229665ac1f7beafb7b591b97134eca05edb771afaf',
    prediction:
      '2ae6be6bf3b9bea7758aff2a63a0a0e86707272cf979a164af274c9c572fea69',
    build: (family: string, variant: number) =>
      compose(family as (typeof layouts)[number], variant),
  },
  {
    name: 'regression-v2',
    families: scenes,
    input: '31e53ac7a7eb48f1c10f6c083b5e02ef5f967218e8f722cc894cf3b1fd061ea5',
    prediction:
      'fc2f74be47653edb28385141876b8301cdd090554da0f54adc8fba673435ad7b',
    build: (family: string, variant: number) =>
      mosaic(family as (typeof scenes)[number], variant),
  },
  {
    name: 'blind-v3',
    families: formats,
    input: 'c8bec205217547c60862797ac3fd554a85cd766373792fd5501899fa3af85b7e',
    prediction: null,
    build: (family: string, variant: number) =>
      register(family as (typeof formats)[number], variant),
  },
];

/** 按登记顺序重建指纹库，排重阶段不读预测文件。 */
export function prepare(batch: (typeof batches)[number]) {
  const prior = history();
  for (const source of batches) {
    const data = collect(prior, source.families, source.build);
    if (source === batch) return data;
    if (data.unique !== 1000 || data.digest !== source.input)
      throw Error('历史集变化 ' + source.name);
    for (const { shape } of data.inputs) prior.add(shape);
  }
  throw Error('未知批次');
}

/** 未登记预测摘要时仍须满足分区与采纳两项质量要求。 */
export function blindExitCode(summary: {
  passed: boolean;
  unchanged: boolean | null;
}) {
  return summary.passed && summary.unchanged !== false ? 0 : 1;
}

async function main() {
  const files = ['eval/frozen.sha256', 'eval/blind.sha256']
    .map((p) => readFileSync(p, 'utf8').trim())
    .join('\n');
  const verify = () => {
    for (const line of files.split('\n')) {
      const [expected, file] = line.split('  ');
      if (hash(readFileSync(file)) !== expected)
        throw Error('冻结文件不一致 ' + file);
    }
  };
  verify();
  const batch =
    batches[
      process.argv.includes('--first')
        ? 0
        : process.argv.includes('--second')
          ? 1
          : 2
    ];
  const compare =
    process.argv.includes('--compare') && batch.prediction !== null;
  const dataset = (compare ? 'paired-' : '') + batch.name;
  const { inputs, ...audit } = prepare(batch);
  console.log({ dataset, ...audit });
  if (audit.unique !== 1000 || audit.digest !== batch.input)
    throw Error('输入尚未登记或已变化');
  verify();
  if (process.argv.includes('--prepare')) return;
  const model = frozenModel();
  mkdirSync('data/out', { recursive: true });
  const dir = mkdtempSync('data/out/' + dataset + '-');
  writeFileSync(
    dir + '/inputs.jsonl',
    inputs.map((item) => JSON.stringify(item)).join('\n') + '\n',
  );
  writeFileSync(dir + '/frozen.sha256', files + '\n');
  const resolver = await createBge();
  const baseline: Awaited<ReturnType<typeof evaluateBook>>[] = [];
  const results: (Pick<Sample, 'family' | 'variant'> &
    Awaited<ReturnType<typeof evaluateBook>>)[] = [];
  try {
    for (const { family, variant, xlsx } of inputs) {
      const sample = batch.build(family, variant);
      if (hash(sample.bytes) !== xlsx) throw Error('工作簿不可复现');
      if (compare)
        baseline.push(
          await evaluateBook(sample, resolver, model, model.threshold, true),
        );
      const result = await evaluateBook(
        sample,
        resolver,
        model,
        model.threshold,
        true,
        true,
      );
      results.push({ family, variant, ...result });
      if (
        !result.counts.exact ||
        result.counts.wrong ||
        result.counts.correct !== result.counts.auto
      )
        writeFileSync(
          dir + '/' + family + '-' + variant + '.xlsx',
          sample.bytes,
        );
    }
  } finally {
    await resolver.dispose();
  }
  verify();
  const aggregate = (rows: typeof baseline) => ({
    ...sum(rows.map((r) => r.counts)),
    overBooks: rows.filter((r) => r.counts.over).length,
    underBooks: rows.filter((r) => r.counts.under).length,
    bothBooks: rows.filter((r) => r.counts.over && r.counts.under).length,
    otherBounds: rows.filter(({ counts: c }) => !c.exact && !c.over && !c.under)
      .length,
    wrongBooks: rows.filter((r) => r.counts.wrong).length,
    wrongWithExactBounds: rows.filter((r) => r.counts.exact && r.counts.wrong)
      .length,
  });
  const total = aggregate(results);
  // 排除耗时和依赖真值的切线正误，回归组对照候选优化后的固定预测。
  const predictionDigest = hash(
    JSON.stringify(
      results.map((r) => [
        r.family,
        r.variant,
        r.actual,
        r.cuts.map(({ valid: _valid, ...cut }) => cut),
        r.outcomes,
        r.wrong,
        r.records,
      ]),
    ),
  );
  const unchanged =
    batch.prediction === null ? null : predictionDigest === batch.prediction;
  const physical = {
    precision: total.hits / total.predicted,
    recall: total.hits / total.regions,
    exactRate: total.exact / total.books,
    passed:
      total.exact === total.books && total.over === 0 && total.under === 0,
  };
  const comparison = compare
    ? {
        baseline: aggregate(baseline),
        fixed: results.filter(
          (r, i) => r.counts.exact && !baseline[i].counts.exact,
        ).length,
        regressed: results.filter(
          (r, i) => !r.counts.exact && baseline[i].counts.exact,
        ).length,
        fallback: results.filter((r) => r.planning?.selected === 'fallback')
          .length,
        exhausted: results.filter((r) => r.planning?.exhausted).length,
      }
    : undefined;
  if (compare)
    writeFileSync(
      dir + '/baseline.jsonl',
      baseline
        .map((r, i) =>
          JSON.stringify({
            family: results[i].family,
            variant: results[i].variant,
            ...r,
          }),
        )
        .join('\n') + '\n',
    );
  const summary = {
    dir,
    dataset,
    audit,
    comparison,
    threshold: model.threshold,
    total,
    physical,
    predictionDigest,
    unchanged,
    passed: physical.passed && total.wrong === 0,
    families: batch.families.map((family) => ({
      family,
      ...aggregate(results.filter((r) => r.family === family)),
    })),
  };
  writeFileSync(
    dir + '/results.jsonl',
    results.map((r) => JSON.stringify(r)).join('\n') + '\n',
  );
  writeFileSync(dir + '/summary.json', JSON.stringify(summary, null, 2));
  console.log({ dir, total, physical, unchanged, passed: summary.passed });
  process.exitCode = blindExitCode(summary);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
