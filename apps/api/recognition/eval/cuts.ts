/** @file 冻结上一轮 M2，在同一批工作簿上只改变候选切线生成范围。 */

import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createBge } from '../core/bge.ts';
import { splitWithPolicy } from '../core/02-regions.ts';
import { XLSX, readWorkbook } from '../core/01-workbook.ts';
import { decide, type Model } from '../train/02-regions/model.ts';
import { evaluateBook, load, regressionRun, sum } from './regions.ts';

const digest = (data: string | Buffer) =>
  createHash('sha256').update(data).digest('hex');
const modelPath = 'train/02-regions/frozen.json';
const modelHash =
  '3146e6a15ab87f73a68b942fbf55d79d4f8c1f2dd09b01b52272dcb1d9f26f67';

/** 摘要覆盖树、特征顺序、训练参数和阈值。文件变化时禁止静默重训。 */
export function frozenModel() {
  const bytes = readFileSync(modelPath);
  if (digest(bytes) !== modelHash) throw Error('M2 冻结模型发生变化');
  const model: Model & {
    /** 上一轮验证集选出的最低接受概率。 */
    threshold: number;
  } = JSON.parse(bytes.toString()) as Model & { threshold: number };
  if (model.threshold !== 0.5) throw Error('M2 阈值发生变化');
  return model;
}

/** 新增的结构对照只计边界。独立表、分页续表及合并说明都使用真实 XLSX 往返。 */
export function* challengeInputs() {
  for (const kind of ['独立表', '分页续表', '别名续表', '合并说明'] as const) {
    for (const transpose of [false, true]) {
      for (const gap of [0, 1]) {
        for (const offset of [0, 1, 2]) {
          const rows: (string | number)[][] = [];
          const point = (r: number, c: number) =>
            transpose ? { r: c, c: r } : { r, c };
          const write = (r: number, c: number, values: (string | number)[]) =>
            values.forEach((value, i) => {
              const p = point(r, c + i);
              const row = (rows[p.r] ??= []);
              row[p.c] = value;
            });
          const header = ['租客', '押金', '起租日期'];
          write(0, 0, header);
          write(1, 0, ['甲', 200, '2026-02-03']);
          write(2, 0, ['乙', 0, '2026-03-04']);
          const top = 3 + gap;
          write(top, offset, [kind === '独立表' ? '费用清单' : '续页']);
          const title = { s: point(top, offset), e: point(top, offset + 2) };
          const second =
            kind === '独立表'
              ? ['承租人', '本月应收', '本月实收']
              : kind === '别名续表'
                ? ['承租人', '租赁押金', '租约开始日期']
                : header;
          if (kind !== '合并说明') write(top + 1, offset, second);
          const bottom = top + (kind === '合并说明' ? 2 : 3);
          for (const r of [bottom - 1, bottom])
            write(r, offset, [
              '丙',
              300,
              kind === '独立表' ? 100 : '2026-04-05',
            ]);

          const ws = XLSX.utils.aoa_to_sheet(Array.from(rows, (r) => r ?? []));
          ws['!merges'] = [title];
          const book = XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(book, ws, '结构对照');
          const bytes = XLSX.write(book, {
            type: 'buffer',
            bookType: 'xlsx',
          }) as Buffer;
          const [sheet] = readWorkbook(
            XLSX.read(bytes, {
              type: 'buffer',
              cellStyles: true,
              sheetStubs: true,
            }),
          );
          const bounds = (
            first: number,
            last: number,
            left: number,
            right: number,
          ) =>
            XLSX.utils.encode_range({
              s: point(first, left),
              e: point(last, right),
            });
          // 续页只要重建了可独立使用的表头就应分开，单纯说明不建立新区域。
          const expected =
            kind !== '合并说明'
              ? [bounds(0, 2, 0, 2), bounds(top, bottom, offset, offset + 2)]
              : [bounds(0, bottom, 0, offset + 2)];
          yield { kind, transpose, gap, offset, expected, sheet };
        }
      }
    }
  }
}

/** 独立暴露对照输入，允许盲测去重时跳过预测。 */
export function challenge() {
  const model = frozenModel();
  const results = [];
  for (const { sheet, ...input } of challengeInputs()) {
    const run = (expand: boolean) =>
      splitWithPolicy(
        sheet,
        (cut) => decide(cut, model, model.threshold).accepted,
        expand,
      ).map((a) => XLSX.utils.encode_range(a.box));
    results.push({ ...input, original: run(false), expanded: run(true) });
  }
  return results;
}

/** 核实上轮工作簿、真值和对照输出的摘要。计时不参与一致性判定。 */
async function main() {
  const model = frozenModel();
  const manifest =
    readFileSync('eval/frozen.sha256', 'utf8').trim() +
    '\n' +
    [
      modelPath,
      'train/02-regions/model.ts',
      'data/regions.ts',
      'eval/regions.ts',
      'eval/cuts.ts',
    ]
      .map((file) => digest(readFileSync(file)) + '  ' + file)
      .join('\n');
  const verify = () => {
    for (const row of manifest.split('\n')) {
      const [hash, file] = row.split('  ');
      if (digest(readFileSync(file)) !== hash)
        throw Error('实验输入发生变化：' + file);
    }
  };
  verify();
  const resolver = await createBge();
  const pairs = [];
  let regression;
  try {
    for (const { sample } of load('regression', new Map())) {
      const run = (expanded: boolean) =>
        evaluateBook(sample, resolver, model, model.threshold, expanded);
      const reverse = sample.variant % 2 === 1;
      const first = await run(reverse);
      const second = await run(!reverse);
      const [original, expanded] = reverse ? [second, first] : [first, second];
      const { family, variant, marks, bytes } = sample;
      pairs.push({
        family,
        variant,
        marks,
        hash: digest(bytes),
        original,
        expanded,
      });
    }
    regression = {
      original: await regressionRun(resolver, model, model.threshold),
      expanded: await regressionRun(resolver, model, model.threshold, true),
    };
  } finally {
    await resolver.dispose();
  }
  const inputs = digest(
    JSON.stringify(
      pairs.map((p) => [
        p.family,
        p.variant,
        p.hash,
        p.marks,
        p.original.expected,
      ]),
    ),
  );
  const baseline = digest(
    JSON.stringify(
      pairs.map(({ original: r }) => [r.actual, r.outcomes, r.counts]),
    ),
  );
  if (
    inputs !==
      '6906635e272b2639fe1d60cfb7a63aaa44d018aa05648d890d7630fd60da498e' ||
    baseline !==
      '0041105b446ff84a568423a3383b14637a8994bd7cd46adcccbd377023d60a60'
  )
    throw Error('历史输入、真值或对照组不一致，无法比较');

  const cases = challenge();
  const changes = pairs.filter(
    (p) => p.original.counts.exact !== p.expanded.counts.exact,
  );
  const original = sum(pairs.map((p) => p.original.counts));
  const expanded = sum(pairs.map((p) => p.expanded.counts));
  const repaired = pairs.reduce(
    (n, p) =>
      n +
      p.original.outcomes.filter(
        (status, i) =>
          status === 'missing' && p.expanded.outcomes[i] === 'correct',
      ).length,
    0,
  );
  // 逐个检查历史切线的标识、深度、模型分数和决定，额外提名不能改变其结果。
  const preserved = pairs.every(({ original, expanded }) =>
    original.cuts.every((old) =>
      expanded.cuts.some((cut) => JSON.stringify(cut) === JSON.stringify(old)),
    ),
  );
  const same =
    JSON.stringify(regression.original) === JSON.stringify(regression.expanded);
  const sameBounds = (a: string[], b: string[]) =>
    JSON.stringify(a) === JSON.stringify(b);
  const stress = {
    books: cases.length,
    original: cases.filter((c) => sameBounds(c.expected, c.original)).length,
    expanded: cases.filter((c) => sameBounds(c.expected, c.expanded)).length,
    under: cases.filter((c) => c.expanded.length < c.expected.length).length,
    over: cases.filter((c) => c.expanded.length > c.expected.length).length,
  };
  verify();
  mkdirSync('data/out', { recursive: true });
  const dir = mkdtempSync('data/out/cuts-');
  const summary = {
    dir,
    modelHash,
    threshold: model.threshold,
    inputs,
    baseline,
    original,
    expanded,
    repaired,
    preserved,
    originalCuts: pairs.reduce((n, p) => n + p.original.cuts.length, 0),
    added: pairs.reduce(
      (n, p) => n + p.expanded.cuts.length - p.original.cuts.length,
      0,
    ),
    recovered: changes.filter((p) => p.expanded.counts.exact).length,
    regressed: changes.filter((p) => p.original.counts.exact).length,
    stress,
    sameRegression: same,
    failures: regression.expanded.failures,
  };
  writeFileSync(dir + '/summary.json', JSON.stringify(summary, null, 2));
  writeFileSync(
    dir + '/pairs.jsonl',
    pairs.map((p) => JSON.stringify(p)).join('\n') + '\n',
  );
  writeFileSync(
    dir + '/checks.json',
    JSON.stringify({ regression, cases }, null, 2),
  );
  writeFileSync(dir + '/frozen.sha256', manifest + '\n');
  console.log(JSON.stringify(summary, null, 2));
  if (
    expanded.over ||
    expanded.under ||
    expanded.missing ||
    expanded.wrong ||
    repaired !== 416 ||
    expanded.confirm !== expanded.recalled ||
    expanded.correct !== expanded.auto ||
    expanded.complete !== expanded.records ||
    expanded.exact !== expanded.books ||
    expanded.bypass ||
    expanded.falseExclusion ||
    expanded.excluded !== expanded.exclude ||
    !preserved ||
    !same ||
    summary.failures.length ||
    stress.expanded !== stress.books
  )
    process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
