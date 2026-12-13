/** @file 对三轮固定输入及独立歧义对照各推理一次，按实际放行清单配对评分。 */
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { pathToFileURL } from 'node:url';
import { AdoptionPolicy, type Decision } from '../core/adoption.ts';
import { XLSX } from '../core/01-workbook.ts';
import { createBge } from '../core/bge.ts';
import type { Sample } from '../data/regions.ts';
import { ambiguityCases } from '../data/ambiguity.ts';
import { batches, prepare, validate } from './blind.ts';
import { evaluateBook } from './regions.ts';
import { frozenModel } from './cuts.ts';

const hash = (data: Buffer | string) =>
  createHash('sha256').update(data).digest('hex');
type Run = Awaited<ReturnType<typeof evaluateBook>>;

/** 只有具体标签和值格同时匹配，或整个关联区域明确暂停，才算对应的复核。 */
export function measure(sample: Sample, run: Run, decision: Decision) {
  const accepted = decision.accepted;
  // 用原始草稿的混记判定，防止通过撤销一部分字段把错误关联洗成正确。
  const wrong = accepted.filter((a) =>
    run.wrong.some(
      (w) =>
        w.id === a.record &&
        w.key === a.key &&
        w.origin.valueRef === a.origin.valueRef,
    ),
  );
  const silent = [];
  let correct = 0,
    recalled = 0,
    bypass = 0,
    needs = 0,
    direct = 0;
  for (const m of sample.marks) {
    if (m.action !== 'auto' && m.action !== 'confirm') continue;
    const matched = accepted.filter(
      (a) =>
        a.origin.sheet === '合成登记' &&
        a.origin.labelRefs.includes(m.label) &&
        m.refs.includes(a.origin.valueRef),
    );
    const notice = decision.reviews.some((r) => {
      if (r.sheet !== '合成登记') return false;
      if (r.scope === 'region') {
        const { s, e } = XLSX.utils.decode_range(r.range);
        return [m.label, ...m.refs].every((ref) => {
          const { r, c } = XLSX.utils.decode_cell(ref);
          return s.r <= r && r <= e.r && s.c <= c && c <= e.c;
        });
      }
      return (
        (r.scope === 'cell'
          ? m.action === 'auto'
          : r.labels.includes(m.label)) &&
        m.refs.every((ref) => r.refs.includes(ref))
      );
    });
    if (m.action === 'confirm') {
      needs++;
      if (matched.length) bypass++;
      else if (notice) {
        recalled++;
        if (
          decision.reviews.some(
            (r) =>
              r.scope === 'field' &&
              r.labels.includes(m.label) &&
              m.refs.length === r.refs.length &&
              m.refs.every((ref) => r.refs.includes(ref)),
          )
        )
          direct++;
      }
      continue;
    }
    if (
      matched.some(
        (a) => a.key === m.key && a.value === m.value && !wrong.includes(a),
      )
    )
      correct++;
    else if (!matched.length && !notice) silent.push(m);
  }
  const counts = {
    books: 1,
    eligible: run.counts.auto,
    released: accepted.length,
    correct,
    wrong: wrong.length,
    silent: silent.length,
    needs,
    recalled,
    direct,
    bypass,
    wrongBooks: Number(wrong.length > 0),
    silentBooks: Number(silent.length > 0),
    regions: decision.reviews.filter((r) => r.scope === 'region').length,
    cells: decision.reviews.filter((r) => r.scope === 'cell').length,
  };
  if (counts.correct + counts.wrong !== counts.released)
    throw Error('自动采用项未能逐项对齐');
  return { counts, wrong, silent };
}

type Counts = ReturnType<typeof measure>['counts'];

/** 以应自动填的真值数为分母，错误放行不会虚增正确覆盖率。 */
function aggregate(rows: Counts[]) {
  const total = { ...rows[0] };
  for (const k of Object.keys(total) as (keyof Counts)[])
    total[k] = rows.reduce((sum, row) => sum + row[k], 0);
  return {
    ...total,
    coverage: total.eligible ? total.correct / total.eligible : null,
  };
}

async function main() {
  const manifest = [
    'eval/frozen.sha256',
    'eval/blind.sha256',
    'eval/risk.sha256',
  ]
    .map((p) => readFileSync(p, 'utf8').trim())
    .join('\n');
  const verify = () => {
    for (const line of manifest.split('\n')) {
      const [digest, file] = line.split('  ');
      if (hash(readFileSync(file)) !== digest)
        throw Error('冻结文件不一致 ' + file);
    }
  };
  verify();
  mkdirSync('data/out', { recursive: true });
  const dir = mkdtempSync('data/out/adoption-');
  console.log(dir);
  writeFileSync(dir + '/frozen.sha256', manifest + '\n');
  const policy = new AdoptionPolicy();
  const model = frozenModel();
  const resolver = await createBge();
  const summaries = [];
  const all: { before: Counts[]; after: Counts[] } = { before: [], after: [] };

  try {
    for (const batch of [...batches, null]) {
      const name = batch?.name ?? 'ambiguity';
      const before: Counts[] = [],
        after: Counts[] = [];
      const predictions = [];
      let previewMs = 0,
        guardedMs = 0;
      const dataset = batch && prepare(batch);
      if (dataset && dataset.digest !== batch.input)
        throw Error('输入变化 ' + name);
      const samples = dataset
        ? (function* () {
            for (const item of dataset.inputs) {
              const sample = batch.build(item.family, item.variant);
              if (hash(sample.bytes) !== item.xlsx)
                throw Error('工作簿重建不一致');
              yield sample;
            }
          })()
        : ambiguityCases();

      for (const sample of samples) {
        if (!batch) validate(sample);
        let original!: Decision, guarded!: Decision;
        const run = await evaluateBook(
          sample,
          resolver,
          model,
          model.threshold,
          true,
          true,
          (sheet, report, planning) => {
            if (!planning) throw Error('缺少组合评分证据');
            const start = performance.now();
            original = policy.preview(sheet, report);
            const split = performance.now();
            previewMs += split - start;
            guarded = policy.decide(sheet, report, planning);
            guardedMs += performance.now() - split;
          },
        );
        const { family, variant } = sample;
        predictions.push([
          family,
          variant,
          run.actual,
          run.cuts.map(({ valid: _valid, ...c }) => c),
          run.outcomes,
          run.wrong,
          run.records,
        ]);
        // 独立复查撤回单向性，防止替换为未审核过的新来源或新值。
        const offered = new Set(
          original.accepted.map((x) => JSON.stringify(x)),
        );
        if (guarded.accepted.some((x) => !offered.has(JSON.stringify(x))))
          throw Error('发现新增放行项');
        const a = measure(sample, run, original);
        const b = measure(sample, run, guarded);
        before.push(a.counts);
        after.push(b.counts);
        if (batch) {
          all.before.push(a.counts);
          all.after.push(b.counts);
        }
        appendFileSync(
          dir + '/' + name + '.jsonl',
          JSON.stringify({
            family,
            variant,
            before: a,
            after: b,
            decision: guarded,
            truth: batch ? undefined : sample.marks,
          }) + '\n',
        );
      }
      const predictionDigest = hash(JSON.stringify(predictions));
      const expected =
        batch &&
        (batch.prediction ??
          '2a14d278545a746c48ce4febc7822b71b1ef56ee0e86ebd9f2b9c92192cf7aac');
      if (expected && predictionDigest !== expected)
        throw Error('原始预测改变 ' + name);
      const summary = {
        name,
        predictionDigest,
        previewMs,
        guardedMs,
        maxRSS: process.resourceUsage().maxRSS,
        before: aggregate(before),
        after: aggregate(after),
      };
      summaries.push(summary);
      console.log(summary);
    }
  } finally {
    await resolver.dispose();
  }
  verify();
  const before = aggregate(all.before),
    after = aggregate(all.after);
  const passed =
    after.books === 3000 &&
    summaries.every(
      ({ after: s }) =>
        !s.wrong &&
        !s.silent &&
        !s.bypass &&
        s.recalled === s.needs &&
        s.direct === s.needs,
    ) &&
    summaries.at(-1)?.after.needs === 48 &&
    summaries.at(-1)?.after.correct === 132;
  const summary = {
    dir,
    before,
    after,
    passed,
    summaries,
    withheldCorrect: before.correct - after.correct,
    coverageDropPoints:
      (100 * (before.correct - after.correct)) / before.eligible,
  };
  writeFileSync(dir + '/summary.json', JSON.stringify(summary, null, 2));
  console.log({ before, after, passed });
  if (!passed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
