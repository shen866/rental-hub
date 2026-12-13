/** @file 检查自动采用权限、独立来源、区域隔离以及静默漏填的严格评分。 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { AdoptionPolicy } from '../core/adoption.ts';
import { ambiguityCases } from '../data/ambiguity.ts';
import { evaluateBook, parse } from './regions.ts';
import { frozenModel } from './cuts.ts';
import { measure } from './risk.ts';
import { createBge } from '../core/bge.ts';
import { register } from '../data/registers.ts';
import { extract } from '../core/pipeline.ts';
import { validate } from './blind.ts';

test('右下两格均合理时不得默认选近格或同额格，单来源的 0 和房号仍能通过', async () => {
  const resolver = await createBge();
  const model = frozenModel();
  const policy = new AdoptionPolicy();
  try {
    for (const sample of ambiguityCases()) {
      if (sample.variant > 1) continue;
      const sheet = parse(sample);
      const report = await extract([sheet], { resolver });
      const old = structuredClone(report);
      const result = policy.decide(sheet, report, {
        vetoed: false,
        exhausted: false,
      });
      assert.deepEqual(report, old);
      assert.equal(result.writeEnabled, false);
      assert.equal(
        result.accepted.find((a) => a.key === 'roomNo')?.value,
        String(sample.variant + 1).padStart(3, '0'),
      );
      const expected = sample.marks.at(-1)!;
      if (expected.action === 'auto') {
        assert.equal(
          result.accepted.find((a) => a.key === expected.key)?.value,
          expected.value,
        );
      } else {
        assert.equal(
          result.accepted.some((a) => a.key === expected.key),
          false,
        );
        const notice = result.reviews.find((r) =>
          r.labels.includes(expected.label),
        );
        assert.deepEqual(new Set(notice?.refs), new Set(expected.refs));
      }
    }
    const sample = register('三联收款簿', 0);
    const run = await evaluateBook(
      sample,
      resolver,
      model,
      model.threshold,
      true,
      true,
      (sheet, report, stats) => {
        assert.ok(stats?.vetoed);
        const result = policy.decide(sheet, report, stats);
        assert.equal(result.accepted.length, 0);
        assert.ok(
          result.reviews.every((r) => r.reason.includes('partition_veto')),
        );
      },
    );
    assert.equal(run.counts.under, 1);
  } finally {
    await resolver.dispose();
  }
});

test('同一表其他位置的警告不算召回，预算耗尽时只留下可定位的区域复核', async () => {
  const sample = [...ambiguityCases()].find((s) => s.family === '唯一来源')!;
  const policy = new AdoptionPolicy();
  const resolver = await createBge();
  try {
    const own = parse(sample);
    const model = frozenModel();
    const run = await evaluateBook(
      sample,
      resolver,
      model,
      model.threshold,
      true,
      true,
      (sheet, report) => {
        const result = policy.decide(sheet, report, {
          vetoed: false,
          exhausted: true,
        });
        assert.equal(result.accepted.length, 0);
        assert.equal(result.reviews[0].scope, 'region');
        assert.match(result.reviews[0].reason, /search_exhausted/);
      },
    );
    const result = measure(sample, run, {
      writeEnabled: false,
      accepted: [],
      reviews: [
        {
          sheet: own.name,
          scope: 'cell',
          labels: [],
          refs: ['Z99'],
          range: 'Z99',
          reason: 'unread_value',
        },
      ],
    });
    assert.equal(result.counts.silent, 3);
  } finally {
    await resolver.dispose();
  }
});

test('同额异址必须逐格回读，不能用重复坐标凑成两份候选', () => {
  const sample = [...ambiguityCases()].find((s) => s.family === '同额异址')!;
  assert.ok(validate(sample));
  const item = sample.marks.at(-1)!;
  item.refs[1] = item.refs[0];
  assert.throws(() => validate(sample), /无效真值/);
});

test('缺少切分风险状态时禁止将原报告直接放行', async () => {
  const sample = [...ambiguityCases()].at(-1)!;
  const sheet = parse(sample);
  const report = await extract([sheet]);
  const policy = new AdoptionPolicy();
  assert.throws(
    () => policy.decide(sheet, report, undefined!),
    /缺少结构风险状态/,
  );
});
