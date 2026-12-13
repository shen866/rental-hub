import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRegion } from '../core/03-layout.ts';
import { classifyMixedForm } from '../core/mixed-form.ts';
import { XLSX, readWorkbook, occupied } from '../core/01-workbook.ts';

/** 构造含一处跨空格填写及两个向下读数的独立合成表。 */
function classify(extra = false) {
  const ws = XLSX.utils.aoa_to_sheet([
    ['入住交接单'],
    ['房号', null, 'C-19'],
    ['承租人', '李甲'],
    ['合同月租', 2800],
    ['房租押金', null, 5600],
    [null, '上期水表', null, null, null, '上期电表'],
    [null, 0, null, null, null, 33],
  ]);
  if (extra) ws.D7 = { t: 'n', v: 99 };
  ws['!merges'] = [XLSX.utils.decode_range('A1:F1')];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, ws, '附表');
  const [sheet] = readWorkbook(book),
    area = {
      box: XLSX.utils.decode_range('A1:F7'),
      xs: [...sheet.cells.values()].filter(occupied),
    };
  return [
    classifyRegion(sheet, area).region.kind,
    classifyMixedForm(sheet, area).region.kind,
  ];
}
test('遗漏标签的列表假设可由完整混向表单纠正，额外非空格阻止重判', () => {
  assert.deepEqual(classify(), ['detail', 'form']);
  const [oldKind, newKind] = classify(true);
  assert.equal(oldKind, newKind);
});
