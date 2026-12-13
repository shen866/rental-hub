/** @file 独立的表单复核标注。右、下均有合理来源时必须核对原格，即使数值相同。 */
import XLSX from 'xlsx';
import type { Sample } from './regions.ts';

/** 四类双来源各 12 张，另配 12 张单一来源对照。保留 0 和前导零。 */
export function* ambiguityCases(): Generator<Sample> {
  for (const family of [
    '等距异值',
    '同额异址',
    '右近下远',
    '下近右远',
    '唯一来源',
  ]) {
    for (let variant = 0; variant < 12; variant++) {
      const rows: (string | number)[][] = [];
      const marks: Sample['marks'] = [];
      const top = variant % 3,
        left = Math.floor(variant / 3);
      const put = (r: number, c: number, value: string | number) => {
        const p = { r: r + top, c: c + left };
        (rows[p.r] ??= [])[p.c] = value;
        return XLSX.utils.encode_cell(p);
      };
      const room = String(variant + 1).padStart(3, '0');
      const person = '承租人' + (variant + 1);
      for (const [j, name, value, key] of [
        [0, '房号', room, 'roomNo'],
        [2, '租客', person, 'tenantName'],
      ] as const)
        marks.push({
          record: 'card',
          label: put(0, j, name),
          refs: [put(0, j + 1, value)],
          key,
          value,
          action: 'auto',
        });

      const [name, key] = (
        [
          ['押金', 'depositAmount'],
          ['月租', 'rentAmount'],
          ['上期水表', 'waterBaseline'],
          ['上期电表', 'powerBaseline'],
        ] as const
      )[variant % 4];
      const label = put(0, 4, name);
      const value = (variant % 3) * 500;
      const dx = family === '下近右远' ? 2 : 1;
      const dy = family === '右近下远' ? 2 : 1;
      const refs = [put(0, 4 + dx, value)];
      if (family !== '唯一来源')
        refs.push(put(dy, 4, family === '同额异址' ? value : value + 300));
      marks.push({
        record: 'card',
        label,
        refs,
        key,
        value: refs.length === 1 ? value : null,
        action: refs.length === 1 ? 'auto' : 'confirm',
      });
      const book = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(Array.from(rows, (row) => row ?? []));
      XLSX.utils.book_append_sheet(book, ws, '合成登记');
      yield {
        family,
        variant,
        bytes: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
        marks,
        boxes: [XLSX.utils.decode_range(ws['!ref']!)],
      };
    }
  }
}
