/** 固定表头、值和台账，经过原件解析、人工划区、真实 CPU 模型及服务端来源和字段决策。 */
import assert from 'node:assert/strict';
import { businessCases } from '../data/semantic-business-cases.ts';
import { extendedCases } from '../data/semantic-extended-cases.ts';
import { semanticCases } from '../data/semantic-cases.ts';
import { XLSX } from '../core/01-workbook.ts';
import {
  recognize,
  matchHeaders,
} from '../../dist/modules/imports/smart/reader.js';
import { applyReview } from '../../dist/modules/imports/smart/regions.js';
import { decideReview } from '../../dist/modules/imports/smart/decision.js';

const summary = {};
const missed = [];
const details = [];
const [cases, minimumAccepted] = process.argv.includes('--extended')
  ? [extendedCases, 138]
  : process.argv.includes('--business')
    ? [businessCases, 45]
    : [semanticCases, 55];
for (const [target, expected, value, labels] of cases) {
  const stats = (summary[target] ??= {
    positive: 0,
    negative: 0,
    modelQueries: 0,
    modelPositive: 0,
    top1: 0,
    auto: 0,
    correct: 0,
    wrong: 0,
    heldNegative: 0,
    rule: 0,
  });
  for (const label of labels) {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([[label], [value]]),
      '资料',
    );
    const smart = await recognize(
      XLSX.write(book, { bookType: 'xlsx', type: 'buffer' }),
    );
    const sheet = smart.sheets[0];
    assert.equal(sheet.degraded, false);
    applyReview(smart, {
      action: 'region',
      sheet: sheet.name,
      range: sheet.regions[0]?.range,
      nextRange: 'A1:A2',
      layout: 'row',
      header: 1,
      start: 2,
      target,
    });
    await matchHeaders(smart.sheets);
    decideReview(smart);
    const field = sheet.regions[0].records[0].fields[0];
    details.push({
      target,
      label,
      expected,
      selected: field.selected,
      status: field.status,
      code: field.code,
      semantic: field.semantic,
    });
    if (expected) stats.positive++;
    else stats.negative++;
    if (field.semantic) {
      stats.modelQueries++;
      if (expected) stats.modelPositive++;
      if (expected && field.semantic.key === expected) stats.top1++;
      else if (expected)
        missed.push({
          target,
          label,
          expected,
          top: field.semantic.key,
          status: field.status,
        });
    } else stats.rule++;
    if (field.status === 'auto_accepted') {
      stats.auto++;
      if (
        field.selected === expected &&
        expected &&
        field.ref === 'A2' &&
        field.normalized === String(value)
      )
        stats.correct++;
      else {
        stats.wrong++;
        console.error('错误自动采用', target, label, field.selected, expected);
      }
    } else {
      assert.equal(field.status, 'review_required', label);
      if (!expected) stats.heldNegative++;
    }
  }
}
console.log(
  JSON.stringify(
    {
      summary,
      missed,
      details: process.argv.includes('--details') ? details : undefined,
    },
    null,
    2,
  ),
);
for (const stats of Object.values(summary)) {
  assert.equal(stats.wrong, 0);
  assert.equal(stats.negative, stats.heldNegative);
  assert.ok(stats.correct > 0);
}

// 固定验收集的正确放行下界，防止靠扩大弃权范围通过零错误检查。
const accepted = Object.values(summary).reduce(
  (sum, stats) => sum + stats.correct,
  0,
);
assert.ok(accepted >= minimumAccepted, '正确自动采用发生回退');
