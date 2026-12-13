/** @file 验证评分能识别来源错位、遗漏和争议项，并回归测试本地模型。 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createBge } from '../core/bge.ts';
import { prepare, readWorkbook, resolvePrepared } from '../core/pipeline.ts';
import { XLSX } from '../core/01-workbook.ts';
import { AcceptanceTruth, independentBook } from '../data/workbooks.ts';
import {
  cards,
  families,
  evaluationBook,
  addLayoutSheets,
} from '../data/cases.ts';
import {
  probes,
  addProbes,
  addValidation,
  validation,
} from '../data/labels.ts';
import { score, scoreLayouts, scoreProbes } from './score.ts';

const heldOut = families.filter((f) => f.split === 'test');

/** 先写出再读回工作簿，覆盖 Excel 格式和坐标在解析时的变化。 */
function input() {
  const bytes = XLSX.write(evaluationBook(), {
    type: 'buffer',
    bookType: 'xlsx',
  });
  return prepare(
    readWorkbook(XLSX.read(bytes, { type: 'buffer', cellNF: true })),
  );
}

test('模板家族整组留出，核对来源坐标与配对争议', async () => {
  for (const family of new Set(families.map((f) => f.family))) {
    assert.equal(
      new Set(families.filter((f) => f.family === family).map((f) => f.split))
        .size,
      1,
    );
  }

  const prepared = input(),
    a = await resolvePrepared(prepared);
  const { cases, summary } = score(a, heldOut);

  assert.equal(summary.joint.total, 19);
  assert.equal(summary.regionRecall.hits, 3);
  assert.equal(
    cases.find((c) => c.id.includes('月结') && c.id.endsWith(':2@A1'))
      ?.actual?.[0].value,
    '001',
  );

  const compact = cases.filter((c) => c.id.startsWith('留出紧凑交接!'));

  assert.deepEqual(
    compact.map((c) => [c.expected?.ref, c.status]),
    [
      ['B1', 'correct'],
      ['A3', 'correct'],
      ['B3', 'correct'],
      ['B4', 'review'],
    ],
  );
  assert.equal(summary.wrong, 0);
  assert.equal(summary.missing, 0);
  assert.ok(cases.some((c) => c.status === 'review' && c.stage === '配对'));
});

test('用户选错合法来源时仍按原始真值定位配对错误', async () => {
  const prepared = input();
  const source = (await resolvePrepared(prepared)).records
    .find((r) => r.sheet === '留出交接')!
    .fields.find((f) => f.label === '押金')!;

  const report = await resolvePrepared(prepared, {
    feedback: { version: 1, mappings: {}, pairs: { [source.pairId!]: 'C5' } },
  });

  const result = score(report, heldOut);

  assert.equal(result.summary.wrong, 1);
  assert.equal(result.summary.confirmationRecall.hits, 1);
  assert.ok(
    result.cases.some((c) => c.status === 'wrong' && c.stage === '配对'),
  );
});

test('同值异址、缺候选与多余填入都能在评分中定位', async () => {
  const report = await resolvePrepared(input());
  const a = score(report, heldOut);
  const rows = report.drafts.filter((r) =>
    r.sourceRecordId.startsWith('留出月结'),
  );

  // 交换两条等额租金的来源，检验仅比较金额会漏掉的错误。
  const [one, two] = rows.map((r) => r.sources.rentAmount);

  assert.ok(one && two);
  [one.valueRef, two.valueRef] = [two.valueRef, one.valueRef];
  const f = report.records
    .find((r) => r.sheet === '留出交接')
    ?.fields.find((f) => f.label === '押金');

  assert.ok(f?.candidates);
  f.candidates = f.candidates.filter((c) => c.id !== 'D4');
  rows[0].fields.tenantName = '多余字段';
  rows[0].sources.tenantName = {
    sheet: '留出月结',
    valueRef: 'H2',
    labelRefs: ['H1'],
    mapping: 'alias',
  };

  const b = score(report, heldOut);

  assert.equal(b.summary.wrong, a.summary.wrong + 3);
  assert.equal(b.summary.joint.hits, a.summary.joint.hits - 2);
  assert.ok(b.cases.some((c) => c.stage === '候选'));
  assert.ok(
    b.cases.some((c) => c.id.includes('@unexpected:') && c.status === 'wrong'),
  );
});

test('结构回归分别核对区域、自动填入以及字段和区域复核', async () => {
  const book = XLSX.utils.book_new();
  addLayoutSheets(book);
  const report = await resolvePrepared(prepare(readWorkbook(book)));
  const { summary } = scoreLayouts(report, cards);

  assert.equal(summary.correctLayouts, summary.sheets);
  assert.equal(summary.correctAuto, summary.expectedAuto);
  assert.equal(summary.recalledConfirmation, summary.expectedConfirmation);
  assert.equal(summary.unexpectedFills, 0);
  const a = score(await resolvePrepared(input()), heldOut);

  assert.deepEqual(
    [a.summary.autoCorrect.hits, a.summary.autoCorrect.total],
    [15, 17],
  );
  assert.equal(a.summary.confirmationRecall.hits, 2);
});

test('80 张合成表的方向与表头正确，10 个争议字段保留右下候选并提示确认', async () => {
  const { book, templates } = independentBook();
  const report = await resolvePrepared(prepare(readWorkbook(book)));
  const { summary, cases } = score(report, templates);

  assert.equal(summary.regionRecall.hits, 90);
  assert.equal(summary.regionPrecision.total, 90);
  assert.equal(summary.wrong, 0);

  // 只核查应由用户判断的标签，避免其他待复核字段抵消漏召回。
  const disputed = cases.filter((c) => c.expectation === 'confirm');

  assert.equal(disputed.length, 10);

  for (const c of disputed) {
    assert.ok(c.confirmation, c.id);
    assert.deepEqual(c.candidates?.slice().sort(), ['A3', 'B2'], c.id);
    assert.deepEqual(c.actual, [], c.id);
    assert.equal(c.selectedRef, null, c.id);
  }
});

test(
  '本地 INT8 仅映射未知字段，按 Sheet 区分同名租金且保留押金争议',
  {
    skip: !existsSync(
      new URL('../train/05-mapping/bge/onnx/model_int8.onnx', import.meta.url),
    ),
  },
  async (t) => {
    const book = evaluationBook();
    addProbes(book);
    addValidation(book);
    const bytes = XLSX.write(book, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    const prepared = prepare(
      readWorkbook(XLSX.read(bytes, { type: 'buffer', cellNF: true })),
    );

    // 使用本地模型执行语义回归，检查业务约束和映射结果。
    const resolver = await createBge();
    t.after(() => resolver.dispose());
    const report = await resolvePrepared(prepared, { resolver });

    assert.equal(report.mode, 'bge_context');
    assert.equal(score(report, heldOut).summary.confirmationRecall.hits, 2);
    const cases = scoreProbes(report, probes).cases.filter(
      (c) => c.label === '每月租金',
    );

    assert.deepEqual(
      cases.map((c) => c.status),
      ['correct', 'review'],
    );
    assert.equal(
      report.drafts.find((d) => d.sourceRecordId.startsWith(cases[0].sheet))
        ?.sources.rentAmount?.mapping,
      'bge_context',
    );

    const original = score(report, heldOut).summary;

    assert.equal(original.wrong, 0);
    assert.equal(original.autoCorrect.hits, 17);

    for (const group of [
      scoreProbes(report, probes),
      scoreProbes(report, validation),
    ]) {
      assert.equal(group.summary.wrong, 0);
      assert.equal(group.summary.missing, 0);
      assert.equal(group.summary.held, group.summary.expectedHold);
      assert.ok(group.summary.correct > 0);
    }

    const receipt = resolver.decisions.find((d) => d.label === '已入账金额');

    assert.ok(receipt);
    assert.deepEqual(receipt.neighbors, ['应收金额', '水表上期']);
    assert.equal(receipt.selected, 'receivedAmount');
    assert.ok(Number.isFinite(receipt.ranked[0].semantic));
    assert.deepEqual(
      new Set(resolver.decisions.map((d) => d.region)),
      new Set(['row', 'column', 'form']),
    );
    assert.ok(resolver.decisions.every((d) => d.label !== '房号'));
  },
);

test('验收真值拒绝将同一家族拆入调试集和留出集', () => {
  const sample = heldOut[0];
  assert.throws(
    () =>
      new AcceptanceTruth([], [sample, { ...sample, split: 'dev' }], [], []),
    /模板家族跨分组/,
  );
});
