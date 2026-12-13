import test from 'node:test';
import assert from 'node:assert/strict';
import { XLSX, readWorkbook } from '../core/01-workbook.ts';
import { independentTables } from '../core/table-cover.ts';
import type { Cell } from '../core/types.ts';

const grid = [
  ['租客姓名', '房间号', '合同月租', null, '房号', 'B-3', 'B-4'],
  ['林甲', 'A-1', 2000, null, '承租人', '金乙', '刘乙'],
  ['江甲', 'A-2', 2500, null, '房租押金', 4000, 5000],
];
/** 构造同表内两个方向相异的完整台账，矩形中保留空隔列。 */
function area(change?: (cells: Cell[]) => void) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(grid), '合成');
  const [sheet] = readWorkbook(book);
  const xs = [...sheet.cells.values()];
  change?.(xs);
  return { box: XLSX.utils.decode_range('A1:G3'), xs };
}
test('密集列表能按独立身份和完整来源拆分，方向与字段顺序可异', () => {
  assert.deepEqual(
    independentTables(area())?.map((a) => XLSX.utils.encode_range(a.box)),
    ['A1:C3', 'E1:G3'],
  );
});
test('相同房号、遗漏格、非法金额、隐藏或公式之一均不足以证明独立', () => {
  for (const edit of [
    (c: Cell) => {
      c.display = 'A-1';
      c.raw = 'A-1';
    },
    (c: Cell) => {
      c.formula = '1+1';
    },
    (c: Cell) => {
      c.hidden = true;
    },
    (c: Cell) => {
      c.ref = 'F1:F2';
    },
  ]) {
    assert.equal(
      independentTables(area((xs) => edit(xs.find((c) => c.ref === 'F1')!))),
      undefined,
    );
  }
  assert.equal(
    independentTables(
      area((xs) => {
        xs.splice(
          xs.findIndex((c) => c.ref === 'C3'),
          1,
        );
      }),
    ),
    undefined,
  );
  assert.equal(
    independentTables(
      area((xs) => {
        const v = xs.find((c) => c.ref === 'C2')!;
        v.raw = v.display = '备注';
      }),
    ),
    undefined,
  );
});
