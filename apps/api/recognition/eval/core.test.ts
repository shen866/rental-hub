/** @file 回归测试单元格读取、布局识别、选格、业务校验和预览安全性。 */

import { createHash } from 'node:crypto';
import type { WorkSheet, WorkBook } from 'xlsx';
import test from 'node:test';
import assert from 'node:assert/strict';
import { XLSX } from '../core/01-workbook.ts';
import { extract, html, readWorkbook } from '../core/pipeline.ts';
import { fixtureBook, gold } from '../data/cases.ts';
import { evaluate } from './score.ts';

const book_new = XLSX.utils.book_new.bind(XLSX.utils);
const book_append_sheet = XLSX.utils.book_append_sheet.bind(XLSX.utils);
const aoa_to_sheet = XLSX.utils.aoa_to_sheet.bind(XLSX.utils);

/** 先构造工作表，再允许用例设置格式、公式等二维数组无法表达的属性。 */
function one(
  rows: unknown[][],
  edit: (ws: WorkSheet, book: WorkBook) => void = () => {},
) {
  const b = book_new(),
    ws = aoa_to_sheet(rows);
  edit(ws, b);
  book_append_sheet(b, ws, '测试');
  return readWorkbook(b);
}

test('四张合成 Sheet、五个区域、分别核对值和来源', async () => {
  const r = await extract(readWorkbook(fixtureBook()));

  assert.deepEqual(
    r.regions.map((x) => x.kind),
    ['detail', 'form', 'detail', 'detail', 'unknown'],
  );
  assert.equal(r.records.length, 6);
  assert.equal(r.writeEnabled, false);
  assert.deepEqual(evaluate(r, gold), {
    checked: 11,
    values: 11,
    refs: 11,
    both: 11,
    failures: [],
  });
  assert.ok(
    r.drafts
      .find((d) => d.recordKind === 'bill_candidate')
      ?.relatedSourceRecordId?.endsWith(':form'),
  );
  assert.ok(r.issues.some((x) => x.code === 'review_region'));
});

test('相同金额互换来源，值指标不变但两个坐标都失败', async () => {
  const r = await extract(readWorkbook(fixtureBook())),
    d = r.drafts.filter((x) => x.sourceRecordId.startsWith('横版租约!'));
  [d[0].sources.rentAmount!.valueRef, d[1].sources.rentAmount!.valueRef] = [
    d[1].sources.rentAmount!.valueRef,
    d[0].sources.rentAmount!.valueRef,
  ];

  assert.deepEqual([evaluate(r, gold).values, evaluate(r, gold).refs], [11, 9]);
});

test('右下两格都像租金，自动保留两个候选供用户判断', async () => {
  const input = one([
    ['房号', '006', '月租', 2300],
    [null, null, 2400],
  ]);

  const baseline = await extract(input);

  assert.equal(baseline.drafts[0].fields.rentAmount, undefined);
  assert.ok(baseline.drafts[0].issues.some((x) => x.code === 'uncertain_pair'));
  const rent = baseline.records[0].fields.find((f) => f.label === '月租')!;

  assert.deepEqual(rent.candidates?.map((c) => c.id).sort(), ['C2', 'D1']);
  assert.equal(rent.selection, null);
});

test('紧邻空白不拿更远金额补位，0 与空白不混淆', async () => {
  const x = await extract(
    one([
      ['房号', '006', '样例'],
      ['月租', null, 2300],
      ['押金', 0],
    ]),
  );

  assert.equal(x.drafts[0].fields.rentAmount, undefined);
  assert.equal(x.drafts[0].fields.depositAmount, 0);
});

test('保留显示格式的 001；不猜公式金额', async () => {
  const x = await extract(
    one(
      [
        ['房号', 1],
        ['押金', 200],
        ['电表上期', 0],
      ],
      (ws) => {
        ws.B1.z = '000';
        ws.B1.w = '001';
        ws.B2.f = '100+100';
      },
    ),
  );

  assert.equal(x.drafts[0].fields.roomNo, '001');
  assert.equal(x.drafts[0].fields.depositAmount, undefined);
  assert.equal(x.drafts[0].fields.powerBaseline, 0);
});

test('公寓和房号精确匹配，多匹配只给复核提示', async () => {
  const input = one([
    ['房号', '006'],
    ['月租', 2200],
  ]);

  const directory = [
    { id: 'correct', apartmentCode: 'A', roomNo: '006' },
    { id: 'other', apartmentCode: 'B', roomNo: '006' },
  ];

  const found = await extract(input, { directory, apartmentCode: 'A' });

  assert.equal(found.drafts[0].matchedRoomId, 'correct');
  const ambiguous = await extract(input, {
    directory: [...directory, { ...directory[0], id: 'second' }],
    apartmentCode: 'A',
  });

  assert.equal(ambiguous.drafts[0].matchedRoomId, null);
  assert.ok(
    ambiguous.drafts[0].issues.some((x) => x.code === 'ambiguous_room'),
  );
});

test('确认文件也不能把实收换成合同租金', async () => {
  const sheets = one([['房号', '001', '本次实收：', 2200]]);
  const source = (await extract(sheets)).records[0].fields[1];
  const report = await extract(sheets, {
    feedback: {
      version: 1,
      pairs: {},
      mappings: { [source.mappingId!]: 'rentAmount' },
    },
  });

  assert.equal(report.drafts[0].fields.rentAmount, undefined);
  assert.ok(
    report.drafts[0].issues.some(
      (i) => i.code === 'business_or_sample_conflict',
    ),
  );
});

test('HTML 预览转义单元格文本', async () => {
  const x = await extract(
    one([
      ['房号', '006'],
      ['租客姓名', '<script>alert(1)</script>'],
    ]),
  );

  const markup = html(x);

  assert.ok(markup.includes('&lt;script&gt;'));
  assert.ok(!markup.includes('<script>alert(1)</script>'));

  // 工作簿内容不能新增可执行脚本，只允许预览页自身的脚本。
  const scripts = [...markup.matchAll(/<script>([\s\S]*?)<\/script>/g)];

  assert.equal(scripts.length, 1);
  assert.ok(!scripts[0][1].includes('alert(1)'));
  assert.ok(
    markup.includes(
      'sha256-' + createHash('sha256').update(scripts[0][1]).digest('base64'),
    ),
  );
});

test('单记录横账出现无效租金且下方没有成对取值时保留明细', async () => {
  const r = await extract(
    one([
      ['房号', '008'],
      ['月租', '水表上期'],
      ['押金', 0],
    ]),
  );

  assert.equal(r.regions[0].axis, 'column');
  assert.equal(r.drafts.length, 1);
  assert.deepEqual(r.drafts[0].fields, { roomNo: '008', depositAmount: 0 });
  assert.ok(
    r.drafts[0].issues.some(
      (i) => i.code === 'invalid_value' && i.ref === 'B2',
    ),
  );
});

test('交接卡整体平移、替换字段名后仍按表单取值', async () => {
  const r = await extract(
    one([
      [],
      [null, '房间号', '008'],
      [null, '租赁押金', '电表上期'],
      [null, 1200, 0],
      [null, '月租', 2200],
    ]),
  );

  assert.deepEqual(
    r.regions.map((x) => x.kind),
    ['form'],
  );
  assert.deepEqual(r.drafts[0].fields, {
    roomNo: '008',
    depositAmount: 1200,
    powerBaseline: 0,
    rentAmount: 2200,
  });
  assert.equal(r.drafts[0].sources.powerBaseline?.valueRef, 'C4');
});

test('只有上方有押金时提示核对原表，不自动取值', async () => {
  const report = await extract(one([[800], ['押金']]));

  assert.deepEqual(report.drafts[0].fields, {});
  assert.equal(report.records[0].fields[0].reason, 'no_clear_adjacent_value');
  assert.ok(html(report).includes('右方和下方没有可用值'));
});

test('内部表头前有无法独立解释的字段时提示区域确认', async () => {
  const r = await extract(one([['押金'], ['房号', '应收金额'], ['005', 100]]));

  assert.deepEqual(r.records, []);
  assert.ok(r.issues.some((i) => i.code === 'uncertain_boundary'));
});

test('后续记录的锚点实际是表单标签，横纵两种方向都保留争议候选', async () => {
  const rows = [
    ['房间号', '001', '补充说明：', '合成样例'],
    ['月租', 0],
    [1200],
  ];

  // 同一组数据按两个方向测试，检查判断是否偏向某一种排布。
  for (const transpose of [false, true]) {
    const input = transpose
      ? rows[0].map((_, i) => rows.map((r) => r[i]))
      : rows;
    const r = await extract(one(input));

    assert.deepEqual(
      r.regions.map((x) => x.kind),
      ['form'],
    );
    assert.equal(r.drafts.length, 1);
    assert.deepEqual(r.drafts[0].fields, { roomNo: '001' });
    const disputed = r.records[0].fields.find((f) => f.label === '月租');

    assert.equal(disputed?.reason, 'ambiguous_candidates');
    assert.deepEqual(
      disputed?.candidates?.map((c) => c.id).sort(),
      [transpose ? 'C1' : 'A3', 'B2'].sort(),
    );
  }
});

test('后续记录缺金额仍保留逐列台账，不把普通房号当成表单标签', async () => {
  const r = await extract(
    one([
      ['房号', '001', '002', '003'],
      ['押金', 0, null, 900],
    ]),
  );

  assert.equal(r.regions[0].axis, 'column');
  assert.deepEqual(
    r.drafts.map((d) => d.fields.roomNo),
    ['001', '002', '003'],
  );
  assert.equal(r.drafts[1].fields.depositAmount, undefined);
});

test('后续锚点出现标签且存在无法归属的数据，整块提示确认', async () => {
  const r = await extract(
    one([
      ['房号', '001', '月租：', 2000],
      ['押金', 900, null, 123],
    ]),
  );

  assert.equal(r.regions[0].kind, 'unknown');
  assert.equal(r.drafts.length, 0);
  assert.ok(r.issues.some((i) => i.code === 'ambiguous_axis'));
});
