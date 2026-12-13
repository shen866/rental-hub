/** @file 验证用户确认的复用范围、预览交互和各处理阶段的可替换性。 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPipeline,
  ImportPipeline,
  prepare,
  readWorkbook,
  resolvePrepared,
  extract,
  html,
} from '../core/pipeline.ts';
import { parseFeedback, type Feedback } from '../core/feedback.ts';
import { XLSX } from '../core/01-workbook.ts';

function input(rows: unknown[][]) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), '签约');
  return readWorkbook(book);
}

// 直接解析准备好的候选，隔离本地模型对规则测试的影响。
const run = (rows: unknown[][], feedback?: Feedback, apartmentCode?: string) =>
  resolvePrepared(prepare(input(rows)), { feedback, apartmentCode });

test('单空列分开的两个台账独立展开，保留原始来源和结构评分', async () => {
  const r = await run([
    ['房号', '月租', null, '房号', '押金'],
    ['001', 2000, null, '002', 0],
  ]);

  assert.deepEqual(
    r.regions.map((x) => x.range),
    ['A1:B2', 'D1:E2'],
  );
  assert.ok(
    r.regions.every((x) => x.axis === 'row' && x.scores?.row && x.scores.form),
  );
  assert.equal(r.drafts[1].sources.depositAmount?.valueRef, 'E2');
});

test('全局匹配只采用所有最大匹配都必须包含的边', async () => {
  const r = await run([[null, '押金'], ['月租', 1000], [2000]]);

  assert.deepEqual(r.drafts[0].fields, {
    depositAmount: 1000,
    rentAmount: 2000,
  });
  assert.ok(r.records[0].fields.every((x) => x.selection === 'global'));
  const conflict = await run([
    [null, '押金'],
    ['月租', 1000],
  ]);

  assert.deepEqual(conflict.drafts[0].fields, {});
  assert.ok(
    conflict.records[0].fields.every((x) => x.reason === 'shared_value_cell'),
  );
});

test('无冒号标签能进入映射，非房租押金明确排除且保留原值', async () => {
  const r = await extract(input([['房号', '001', '门禁卡押金', 600]]));
  const f = r.records[0].fields[1];

  assert.equal(f.risk, 'excluded');
  assert.equal(f.valueRef, 'D1');
  assert.equal(f.raw, 600);
  assert.equal(r.drafts[0].fields.depositAmount, undefined);
  assert.match(html(r), /专项押金/);
});

test('确认一次应用整列，跨模板及跨公寓失效，错误值重新校验', async () => {
  const rows = [
    ['房号', '押金', '约定价'],
    ['001', 200, 2100],
    ['002', 0, 2300],
  ];

  const r = await run(rows, undefined, 'A');
  const token = r.records[0].fields[2].mappingId!;

  assert.equal(r.records[1].fields[2].mappingId, token);
  const feedback = parseFeedback({
    version: 1,
    pairs: {},
    mappings: { [token]: 'rentAmount' },
  });
  const checked = await run(rows, feedback, 'A');

  assert.deepEqual(
    checked.drafts.map((d) => d.fields.rentAmount),
    [2100, 2300],
  );
  assert.ok(
    checked.drafts.every((d) => d.sources.rentAmount?.mapping === 'user'),
  );
  assert.equal(
    (await run(rows, feedback, 'B')).drafts[0].fields.rentAmount,
    undefined,
  );
  rows[1][2] = '缺失';

  assert.ok(
    (await run(rows, feedback, 'A')).drafts[0].issues.some(
      (i) => i.code === 'invalid_value',
    ),
  );
  rows[0][2] = '其他价';

  assert.equal(
    (await run(rows, feedback, 'A')).drafts[1].fields.rentAmount,
    undefined,
  );
  assert.throws(() =>
    parseFeedback({ version: 1, pairs: {}, mappings: { [token]: 'badKey' } }),
  );
});

test('争议金额只接受当前表单中的合法格子，原值变化需重新选择', async () => {
  const rows = [
    ['房号', '006', '押金', 0],
    [null, null, 800],
  ];

  const r = await run(rows);
  const token = r.records[0].fields[1].pairId!;

  assert.match(html(r), /data-kind="pairs"/);
  const feedback: Feedback = {
    version: 1,
    pairs: { [token]: 'D1' },
    mappings: {},
  };

  assert.equal((await run(rows, feedback)).drafts[0].fields.depositAmount, 0);
  await assert.rejects(
    run(rows, { ...feedback, pairs: { [token]: 'B1' } }),
    /不合法/,
  );
  rows[0][3] = 123;

  assert.equal(
    (await run(rows, feedback)).drafts[0].fields.depositAmount,
    undefined,
  );
});

test('样本冲突阻止填写，统计异常保留值并提示', async () => {
  const r = await run([
    ['房号', '月租', '租客'],
    ['001', 2000, '张三'],
    ['002', 2050, '李四'],
    ['003', 2100, '王五'],
    ['004', 21000, '13000000001'],
  ]);

  const d = r.drafts[3];

  assert.equal(d.fields.tenantName, undefined);
  assert.equal(d.fields.rentAmount, 21000);
  assert.ok(d.issues.some((i) => i.code === 'statistical_outlier'));
  assert.ok(d.issues.some((i) => i.code === 'business_or_sample_conflict'));
});

test('同房号的不同租客不能自动关联合同和账单', async () => {
  const r = await run([
    ['房号', '租客', '月租'],
    ['001', '甲', 2100],
    [],
    [],
    ['房号', '租客', '应收金额'],
    ['001', '乙', 2100],
  ]);

  assert.equal(r.drafts[1].relatedSourceRecordId, undefined);
  assert.ok(r.drafts[1].issues.some((i) => i.code === 'parent_not_confirmed'));
});

test('隐含百分比和隐藏来源均不自动填入，空白与零保持区分', async () => {
  const sheets = input([
    ['房号', '月租', '押金'],
    ['001', 2000, 0],
    ['002', 0.5, 800],
  ]);

  const sheet = sheets[0];
  sheet.cells.get('B3')!.format = '0%';
  sheet.cells.get('C3')!.hidden = true;
  const report = await resolvePrepared(prepare(sheets));

  assert.equal(report.drafts[0].fields.depositAmount, 0);
  assert.deepEqual(report.drafts[1].fields, { roomNo: '002' });
  assert.ok(report.drafts[1].issues.some((i) => i.code === 'hidden_source'));
});

test('预览导出同步表头和单次选格，重验后可再次导出已确认项', async () => {
  const { runInNewContext } = await import('node:vm');
  const rows = [
    ['房号', '押金', '约定价'],
    ['001', 0, 1800],
    ['002', 200, 2200],
    [],
    [],
    ['房号', '009', '月租', 1100],
    [null, null, 1200],
  ];

  const initial = await run(rows);

  /** 用最小化的页面控件模拟浏览器交互，在虚拟机中执行实际预览脚本。 */
  function controls(markup: string) {
    const selects = [
      ...markup.matchAll(/<select data-kind="(\w+)" data-id="(\w+)">/g),
    ].map(([, kind, id]) => ({
      dataset: { kind, id },
      value: '',
      onchange: () => {},
    }));

    const button = { onclick: () => {} };
    let blob: Blob;
    const document = {
      querySelectorAll: () => selects,
      createElement: () => ({
        /** 模拟下载链接，测试只读取生成的 Blob，不触发真实下载。 */
        click() {},
      }),
      getElementById: (id: string) => (id === 'save' ? button : {}),
    };

    const URL = {
      createObjectURL: (b: Blob) => {
        blob = b;
        return 'blob:test';
      },
    };
    runInNewContext(markup.match(/<script>([\s\S]*)<\/script>/)![1], {
      document,
      URL,
      Blob,
      setTimeout: () => {},
    });

    return {
      selects,
      /** 触发页面的导出处理器并解析确认文件，确保输出可直接用于下一轮重验。 */
      async save() {
        button.onclick();
        return parseFeedback(JSON.parse(await blob.text()));
      },
    };
  }

  const page = controls(html(initial));

  // 同一表头下的控件共享映射标识，一次操作应同步到其他记录。
  const group = page.selects.filter(
    (s) => s.dataset.id === initial.records[0].fields[2].mappingId,
  );

  assert.equal(group.length, 2);
  group[0].value = 'rentAmount';
  group[0].onchange();

  assert.equal(group[1].value, 'rentAmount');
  const choice = page.selects.find((s) => s.dataset.kind === 'pairs')!;
  choice.value = 'C7';
  choice.onchange();
  const feedback = await page.save();
  const r = await run(rows, feedback);

  assert.deepEqual(
    r.drafts.map((d) => d.fields.rentAmount),
    [1800, 2200, 1200],
  );
  assert.deepEqual(await controls(html(r)).save(), feedback);
});

test('替换读取、映射和渲染方法只影响当前流水线，其他阶段仍执行', async () => {
  const sheets = input([['房号', '001', '月租', 1200]]);
  const pipeline = createPipeline({
    readFile: () => sheets,
    /** 测试策略仅映射房号，用于验证替换阶段后不会额外调用默认模型。 */
    mapFields(record, resolver) {
      assert.equal(resolver, undefined);
      return Promise.resolve(
        record.fields.map((f) =>
          f.label === '房号' ? { key: 'roomNo', mapping: 'test' } : null,
        ),
      );
    },
    html: (report) => report.regions[0].kind,
  });

  // 通过文件入口运行装配后的流程，检查替换的方法是否实际被调用。
  const report = await pipeline.extractFile('synthetic.xlsx');

  assert.equal(pipeline.html(report), 'form');
  assert.deepEqual(report.drafts[0].fields, { roomNo: '001' });
  assert.equal(report.writeEnabled, false);
  assert.equal(
    (await resolvePrepared(prepare(sheets))).drafts[0].fields.rentAmount,
    1200,
  );
});

test('替换区域判定后，未知区域停止展开并提示复核', () => {
  const pipeline = createPipeline({
    classifyRegion: (sheet) => ({
      region: {
        id: sheet.name + '!A1:B1',
        sheet: sheet.name,
        range: 'A1:B1',
        kind: 'unknown',
      },
    }),
  });

  const prepared = pipeline.prepare(input([['房号', '001']]));

  assert.deepEqual(prepared.blocks, []);
  assert.deepEqual(prepared.issues, [
    { regionId: '签约!A1:B1', code: 'review_region' },
  ]);
});

/** 记录会话的创建和释放次数，避免生命周期测试依赖模型文件。 */
function trackedModel() {
  const calls = { opened: 0, closed: 0 };
  function open() {
    calls.opened++;
    return Promise.resolve(
      Object.assign(() => Promise.resolve({}), {
        mode: 'test',
        suggestions: new Map(),
        decisions: [],
        /** 记录会话释放次数，用于检查异常路径和外部会话的所有权。 */
        dispose() {
          calls.closed++;
          return Promise.resolve();
        },
      }),
    );
  }

  return { calls, open };
}

test('流水线为每次提取独立创建模型，阶段抛错时同样释放', async () => {
  const model = trackedModel();
  const sheets = input([['房号', '001', '月租', 1200]]);
  const pipeline = new ImportPipeline({}, model.open);
  const failing = new ImportPipeline(
    {
      /** 模拟单条记录校验失败，检查模型资源是否仍会释放。 */
      validateRecord() {
        throw Error('模拟校验失败');
      },
    },
    model.open,
  );

  const [first, second] = await Promise.all([
    pipeline.extract(sheets),
    pipeline.extract(sheets),
  ]);
  assert.deepEqual(first, second);
  assert.notEqual(first.records, second.records);
  assert.deepEqual(model.calls, { opened: 2, closed: 2 });

  await assert.rejects(failing.extract(sheets), /模拟校验失败/);
  assert.deepEqual(model.calls, { opened: 3, closed: 3 });
});

test('重验不加载默认模型，注入的模型由调用方释放', async () => {
  const model = trackedModel();
  const pipeline = new ImportPipeline({}, model.open);
  const sheets = input([['房号', '001', '月租', 1200]]);
  const prepared = pipeline.prepare(sheets);
  const rules = await pipeline.resolvePrepared(prepared);
  assert.equal(rules.mode, 'rules');
  assert.deepEqual(model.calls, { opened: 0, closed: 0 });

  const resolver = await model.open();
  const report = await pipeline.extract(sheets, { resolver });
  assert.equal(report.mode, 'test');
  assert.deepEqual(report.drafts, rules.drafts);
  assert.deepEqual(model.calls, { opened: 1, closed: 0 });
  await resolver.dispose();
  assert.equal(model.calls.closed, 1);
});

test('同一份准备结果可以反复复核，已导出的区域和草稿互不污染', async () => {
  const plan = prepare(
    input([
      ['房号', '月租'],
      ['001', 1200],
      ['002', 1200],
    ]),
  );
  const first = await resolvePrepared(plan);
  const expected = structuredClone(first);

  first.regions[0].range = '改写过的范围';
  first.issues.push({ regionId: first.regions[0].id, code: 'test' });
  first.records[0].fields[0].label = '其他标签';
  first.drafts[0].fields.rentAmount = 1;

  assert.deepEqual(await resolvePrepared(plan), expected);
});

test('重复区域、重复来源记录和错位草稿在生成预览前被拒绝', async () => {
  const sheets = input([['房号', '001', '月租', 1200]]);
  const duplicated = createPipeline({
    /** 故意返回同一范围两次，验证计划拒绝重复区域。 */
    splitRegions(sheet) {
      const area = {
        box: XLSX.utils.decode_range('A1:D1'),
        xs: [...sheet.cells.values()],
      };
      return [area, area];
    },
  });
  assert.throws(() => duplicated.prepare(sheets), /区域标识重复/);

  const plan = prepare(sheets);
  const { records, drafts } = await resolvePrepared(plan);
  const repeated = createPipeline({
    extractRecords: () => [records[0], records[0]],
  });
  await assert.rejects(repeated.resolvePrepared(plan), /来源记录重复/);

  const wrong = createPipeline({
    validateRecord: () => ({ ...drafts[0], sourceRecordId: '另一条记录' }),
  });
  await assert.rejects(wrong.resolvePrepared(plan), /草稿与来源记录不一致/);
});

test('替换复核策略也不能把等额租金的来源格借给另一条记录', async () => {
  const plan = prepare(
    input([
      ['房号', '月租'],
      ['001', 1200],
      ['002', 1200],
    ]),
  );
  const pipeline = createPipeline({
    /** 故意交换等额租金的来源，验证最终校验能够拦截错位坐标。 */
    buildPreview(batch) {
      const [first, second] = [...batch];
      first.draft.sources.rentAmount = second.draft.sources.rentAmount;
    },
  });

  await assert.rejects(pipeline.resolvePrepared(plan), /草稿字段缺少对应来源/);
  const report = await resolvePrepared(plan);
  assert.deepEqual(
    report.drafts.map((d) => d.sources.rentAmount?.valueRef),
    ['B2', 'B3'],
  );
});
