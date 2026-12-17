/** @file 检查 M2 家族隔离、候选裁决权限、数值树推理和字段与记录的独立计分。 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { families, render } from '../data/regions.ts';
import { readWorkbook, XLSX } from '../core/01-workbook.ts';
import { splitRegions, splitWithPolicy } from '../core/02-regions.ts';
import { createPipeline } from '../core/pipeline.ts';
import { features, predict, type Model } from '../train/02-regions/model.ts';
import { compare, separates } from './regions.ts';
import { challenge, frozenModel } from './cuts.ts';
import { blindExitCode } from './blind.ts';

test('盲测退出状态同时检查质量与已有预测基线', () => {
  for (const unchanged of [true, false, null]) {
    assert.equal(blindExitCode({ passed: false, unchanged }), 1);
  }
  assert.equal(blindExitCode({ passed: true, unchanged: false }), 1);
  assert.equal(blindExitCode({ passed: true, unchanged: true }), 0);
  assert.equal(blindExitCode({ passed: true, unchanged: null }), 0);
});

test('M2 的训练、验证、回归组按布局族隔离，工作簿字节可重现', () => {
  const groups = [
    families('train'),
    families('validation'),
    families('regression'),
  ].map((g) => [...g]);
  assert.deepEqual(
    groups.map((g) => g.length),
    [80, 20, 20],
  );
  assert.equal(new Set(groups.flat().map((f) => f.family)).size, 120);
  const spec = groups[0][0];
  assert.deepEqual(render(spec, 0).bytes, render(spec, 0).bytes);
});

test('切线否决可以防止拆散同一条记录，坐标相同不能代替记录完整性', async () => {
  const spec = [...families('train')].find(
    (f) => f.kind === 2 && f.width === 5,
  )!;
  const sample = render(spec, 1);
  const [sheet] = readWorkbook(XLSX.read(sample.bytes, { type: 'buffer' }));
  const fixed = createPipeline({
    splitRegions: (s) =>
      splitWithPolicy(s, (cut) => {
        assert.equal(separates(cut, sample.boxes), false);
        assert.ok(Object.values(features(cut)).every(Number.isFinite));
        return false;
      }),
  });
  const baseline = createPipeline();
  const a = compare(
    sample,
    await baseline.resolvePrepared(baseline.prepare([sheet])),
  );
  const b = compare(
    sample,
    await fixed.resolvePrepared(fixed.prepare([sheet])),
  );
  assert.equal(a.counts.fragmented, spec.height);
  assert.equal(b.counts.fragmented, 0);
  assert.equal(a.counts.correct, b.counts.correct);
  assert.equal(b.counts.complete, spec.height);
  assert.equal(b.counts.exact, 1);
});

test('全接受策略复现基线，独立连通域不能被策略合并', () => {
  for (const spec of families('validation')) {
    const sample = render(spec, 0);
    const [sheet] = readWorkbook(XLSX.read(sample.bytes, { type: 'buffer' }));
    assert.deepEqual(
      splitWithPolicy(sheet, () => true),
      splitRegions(sheet),
    );
    if (spec.kind === 6) {
      const areas = splitWithPolicy(sheet, () =>
        assert.fail('独立连通域无需候选裁决'),
      );
      assert.equal(areas.length, 2);
    }
  }
});

test('数值树阈值相等时取左子树，多轮叶值累加后求概率，拒绝无效特征', () => {
  const model: Model = {
    features: ['gap'],
    trees: [[0, 1, -2, 1], 2],
    version: 'test',
  };
  assert.equal(predict(model, [1]), 0.5);
  assert.ok(predict(model, [2]) > 0.9);
  assert.throws(() => predict(model, [NaN]), /特征无效/);
  assert.throws(() => predict(model, []), /特征无效/);
});

test('固定 M2 模型，只在原规则无候选时允许补充切线，否决后保留整块', () => {
  const model = frozenModel();
  assert.equal(model.threshold, 0.5);
  assert.equal(model.trees.length, 60);
  const spec = [...families('regression')].find((f) => f.kind === 9)!;
  for (const variant of [2, 3]) {
    const sample = render(spec, variant);
    const [sheet] = readWorkbook(XLSX.read(sample.bytes, { type: 'buffer' }));
    const original = splitWithPolicy(sheet, () =>
      assert.fail('原策略不应找到候选'),
    );
    assert.equal(original.length, 1);
    let seen = 0;
    const unchanged = splitWithPolicy(
      sheet,
      (cut) => {
        seen++;
        assert.equal(separates(cut, sample.boxes), true);
        return false;
      },
      true,
    );
    assert.equal(seen, 1);
    assert.deepEqual(unchanged, original);
  }
});

test('标题前的候选切线不能穿过另一合并单元格', () => {
  const rows = [
    ['租客', '月租', '押金', '编号'],
    ['甲', 2000, 0, '001'],
    ['乙', 2100, 0, '002'],
    ['账单'],
    ['租客', '应收金额', '实收金额'],
    ['甲', 2000, 1900],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!merges'] = ['A4:C4', 'D3:D4'].map((ref) => XLSX.utils.decode_range(ref));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, ws, '合并跨界');
  const [sheet] = readWorkbook(book);
  const areas = splitWithPolicy(
    sheet,
    () => assert.fail('不能提名跨合并格切线'),
    true,
  );
  assert.equal(areas.length, 1);
});

test('新结构对照覆盖横纵方向、紧贴标题、单格间距、错位以及别名续表', () => {
  const results = challenge();
  assert.equal(results.length, 48);
  for (const item of results) {
    assert.equal(item.expected.length, item.kind === '合并说明' ? 1 : 2);
    assert.deepEqual(item.expanded, item.expected, JSON.stringify(item));
  }
});

test('独立盲测的十种布局可重建，来源与真值逐格一致', async () => {
  const { compose, layouts } = await import('../data/blind.ts');
  const { validate } = await import('./blind.ts');
  assert.equal(layouts.length, 10);
  for (const layout of layouts) {
    for (const variant of [0, 1]) {
      const sample = compose(layout, variant);
      assert.deepEqual(sample.bytes, compose(layout, variant).bytes);
      assert.ok(validate(sample));
      sample.marks[0].value = '错误来源';
      assert.throws(() => validate(sample), /无效真值/);
    }
  }
});

test('物理区域按独立表头划分，横纵续页包含各自标题，空白和页中说明不单独成块', async () => {
  const { compose } = await import('../data/blind.ts');
  const ranges = (variant: number) =>
    compose('分页换称', variant).boxes.map((box) =>
      XLSX.utils.encode_range(box),
    );
  assert.deepEqual(ranges(0), ['A1:F3', 'A5:F11']);
  assert.deepEqual(ranges(1), ['A1:E6', 'G1:K6']);
  assert.deepEqual(ranges(6), ['A1:G7', 'A8:G14']);
  for (const family of ['页中说明', '跨栏留白', '分组表头'] as const)
    assert.equal(compose(family, 0).boxes.length, 1);
});

test('错位三表、并排列表和阶梯卡片逐次提名，模型否决时不得提前拆开', async () => {
  const { compose } = await import('../data/blind.ts');
  const { parse } = await import('./regions.ts');
  const { decide } = await import('../train/02-regions/model.ts');
  const model = frozenModel();
  for (const [family, variant] of [
    ['错层三表', 0],
    ['阶梯卡片', 0],
    ['长短并栏', 11],
    ['分页换称', 7],
    ['卡片附清单', 8],
  ] as const) {
    const sample = compose(family, variant);
    const sheet = parse(sample);
    const calls: number[] = [];
    const areas = splitWithPolicy(
      sheet,
      (cut, _, depth) => {
        calls.push(depth);
        assert.ok(separates(cut, sample.boxes));
        return decide(cut, model, model.threshold).accepted;
      },
      true,
    );
    assert.deepEqual(
      areas.map((a) => a.box),
      sample.boxes,
    );
    assert.deepEqual(
      calls,
      sample.boxes.slice(1).map((_, i) => i),
    );

    let proposed = 0;
    const vetoed = splitWithPolicy(
      sheet,
      () => {
        proposed++;
        return false;
      },
      true,
    );
    assert.equal(proposed, 1);
    assert.equal(vetoed.length, 1);
  }
});

test('并列表的合并标题下方若有跨界合并格，不得从中间提名切线', () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ['甲楼', null, null, '乙楼'],
    ['房号', '租客', '月租', '房号', '租客', '月租'],
    ['001', '甲', 2000, '002', '乙', 2000],
    [null, null, '两楼合计'],
  ]);
  ws['!merges'] = ['A1:C1', 'D1:F1', 'C4:D4'].map((ref) =>
    XLSX.utils.decode_range(ref),
  );
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, ws, '并栏');
  const [sheet] = readWorkbook(book);
  assert.equal(
    splitWithPolicy(sheet, () => assert.fail('切线穿过合并格'), true).length,
    1,
  );
});

test('第二轮盲测独立排版，区块互不重叠且各自包含完整标签和来源值', async () => {
  const { mosaic, scenes } = await import('../data/mosaic.ts');
  const { validate } = await import('./blind.ts');
  const { layouts } = await import('../data/blind.ts');
  assert.equal(new Set([...layouts, ...scenes]).size, 20);
  const sizes = [1, 1, 1, 2, 2, 3, 3, 4, 3, 4];
  for (const [index, family] of scenes.entries()) {
    for (const variant of [0, 1, 13, 42]) {
      const sample = mosaic(family, variant);
      assert.equal(sample.boxes.length, sizes[index]);
      assert.deepEqual(sample, mosaic(family, variant));
      assert.ok(validate(sample));
      for (const [i, a] of sample.boxes.entries()) {
        for (const b of sample.boxes.slice(i + 1))
          assert.ok(
            a.e.r < b.s.r || b.e.r < a.s.r || a.e.c < b.s.c || b.e.c < a.s.c,
          );
        assert.ok(
          sample.marks.some((m) =>
            [m.label, ...m.refs].every((ref) => {
              const p = XLSX.utils.decode_cell(ref);
              return (
                p.r >= a.s.r && p.r <= a.e.r && p.c >= a.s.c && p.c <= a.e.c
              );
            }),
          ),
        );
      }
    }
  }
});

test('组合评分保留跨分栏的完整记录，标题与下一张表共同入选', async () => {
  const { mosaic } = await import('../data/mosaic.ts');
  const { RegionPlanner } = await import('../core/region-plans.ts');
  const { parse } = await import('./regions.ts');
  const { decide } = await import('../train/02-regions/model.ts');
  const model = frozenModel();
  for (const kind of [
    '行列双留白',
    '分组列带',
    '单格题签',
    '四格台账',
    '卡片矩阵',
    '长表旁挂卡',
  ] as const) {
    const sample = mosaic(kind, 0);
    const sheet = parse(sample);
    const { plan, stats } = new RegionPlanner(sheet, (cut) =>
      decide(cut, model, model.threshold),
    ).select();
    assert.ok(plan);
    assert.deepEqual(
      plan.areas.map((a) => a.box),
      sample.boxes,
    );
    assert.equal(plan.choices.length, sample.boxes.length - 1);
    if (sample.boxes.length > 1) assert.ok(stats.viable > plan.choices.length);
    // 用格子身份核对完整覆盖，同额异址也不得丢失或复用。
    const refs = plan.areas.flatMap((a) => a.xs.map((c) => c.ref));
    assert.deepEqual(
      refs.sort(),
      [...sheet.cells.values()]
        .filter((c) => c.raw !== null)
        .map((c) => c.ref)
        .sort(),
    );
  }
});

test('模型否决全部候选时，组合搜索不能强行切开重复表头', async () => {
  const { mosaic } = await import('../data/mosaic.ts');
  const { parse } = await import('./regions.ts');
  const { RegionPlanner } = await import('../core/region-plans.ts');
  const sheet = parse(mosaic('单格题签', 0));
  const { plan, stats } = new RegionPlanner(sheet, () => ({
    accepted: false,
    score: 0.49,
  })).select();
  assert.equal(plan, null);
  assert.ok(stats.rejected > 0);
  assert.equal(stats.rejected, stats.viable);
});

test('完整度最高的分法被否决时，不采用分数更低且会错配记录的分法', async () => {
  const { mosaic } = await import('../data/mosaic.ts');
  const { parse } = await import('./regions.ts');
  const { RegionPlanner } = await import('../core/region-plans.ts');
  const { decide } = await import('../train/02-regions/model.ts');
  const model = frozenModel();
  for (const [family, variant] of [
    ['品字三表', 87],
    ['四格台账', 54],
    ['四格台账', 66],
  ] as const) {
    const sheet = parse(mosaic(family, variant));
    const result = new RegionPlanner(sheet, (cut) =>
      decide(cut, model, model.threshold),
    ).select();
    assert.ok(result.stats.viable > result.stats.rejected);
    assert.equal(result.stats.vetoed, true);
    assert.equal(result.stats.selected, 'fallback');
    assert.equal(result.plan, null);
  }
});

test('超出组合预算的工作表不返回局部分区', async () => {
  const { RegionPlanner } = await import('../core/region-plans.ts');
  const book = XLSX.utils.book_new();
  const rows = Array.from({ length: 1001 }, (_, i) => [String(i), i]);
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), '大表');
  const [sheet] = readWorkbook(book);
  const result = new RegionPlanner(sheet, () =>
    assert.fail('超出预算不调用模型'),
  ).select();
  assert.equal(result.stats.exhausted, true);
  assert.equal(result.plan, null);
});

test('第三轮独立登记簿的版式、标题和逐记录来源可复现，前两轮不共享家族', async () => {
  const { formats, register } = await import('../data/registers.ts');
  const { scenes } = await import('../data/mosaic.ts');
  const { layouts } = await import('../data/blind.ts');
  const { validate } = await import('./blind.ts');
  assert.equal(new Set([...layouts, ...scenes, ...formats]).size, 30);
  const sizes = [1, 1, 1, 1, 2, 2, 2, 3, 4, 4];
  for (const [i, family] of formats.entries()) {
    for (const variant of [0, 1, 18, 97]) {
      const sample = register(family, variant);
      assert.deepEqual(sample, register(family, variant));
      assert.equal(sample.boxes.length, sizes[i]);
      assert.ok(validate(sample));

      // 每条记录完整落在同一矩形内，每个矩形都有已标注的记录。
      const owners = new Map<string, number>();
      for (const mark of sample.marks) {
        const owner = sample.boxes.findIndex((b) =>
          [mark.label, ...mark.refs].every((ref) => {
            const p = XLSX.utils.decode_cell(ref);
            return b.s.r <= p.r && p.r <= b.e.r && b.s.c <= p.c && p.c <= b.e.c;
          }),
        );
        assert.ok(owner >= 0);
        if (owners.has(mark.record))
          assert.equal(owners.get(mark.record), owner);
        owners.set(mark.record, owner);
      }
      assert.equal(new Set(owners.values()).size, sizes[i]);
    }
  }
});
